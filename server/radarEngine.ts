import { createHash } from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type {
  ContentKind,
  FeedbackDelta,
  FeedbackVote,
  FreebieItem,
  ObtainMode,
  RadarCategory,
  TutorialStep,
} from '../src/types/radar';
import { FREEBIE_ITEMS } from '../src/data/freebieRadarData';
import { collectBuiltinFeed } from './rssCollector';
import { toFreebieItem } from './rssMapper';
import { createPersistentStore } from './jsonPersistence';
import { logger, describeError } from './logger';

export interface LiveFeedResponse {
  items: FreebieItem[];
  fetchedAt: string;
  liveSources: Array<{
    id: string;
    name: string;
    status: 'live' | 'fallback';
    count: number;
  }>;
  feedbackDeltas: Record<string, FeedbackDelta>;
  fromCache: boolean;
}

/**
 * 投票增量必须持久化：它是叠加在基线 verifiedCount / expiredReports 上的
 * 社区修正值，重启归零会让「已失效」标记全部消失，比热词丢失严重得多。
 */
const feedbackStore = createPersistentStore<FeedbackDelta>({
  fileName: 'feedback-deltas.json',
  maxEntries: 500,
  hydrate: (raw) => {
    if (!Array.isArray(raw)) return null;
    const out: Array<[string, FeedbackDelta]> = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const itemId = typeof rec.itemId === 'string' ? rec.itemId : '';
      if (!itemId) continue;
      const toCount = (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
      const validDelta = toCount(rec.validDelta);
      const expiredDelta = toCount(rec.expiredDelta);
      // 全零条目没有意义，不入库
      if (validDelta === 0 && expiredDelta === 0) continue;
      out.push([itemId, { validDelta, expiredDelta }]);
    }
    return out;
  },
  serialize: (entries) =>
    entries.map(([itemId, delta]) => ({
      itemId,
      validDelta: delta.validDelta,
      expiredDelta: delta.expiredDelta,
    })),
});

export function recordFeedbackVote(
  itemId: string,
  nextVote: FeedbackVote | null,
  previousVote?: FeedbackVote | null
): FeedbackDelta {
  feedbackStore.ensureLoaded();

  const current = feedbackStore.map.get(itemId) ?? { validDelta: 0, expiredDelta: 0 };
  const updated: FeedbackDelta = { ...current };

  if (previousVote === 'valid') updated.validDelta = Math.max(0, updated.validDelta - 1);
  if (previousVote === 'expired') updated.expiredDelta = Math.max(0, updated.expiredDelta - 1);

  if (nextVote === 'valid') updated.validDelta += 1;
  if (nextVote === 'expired') updated.expiredDelta += 1;

  // 撤销到全零就没有记录的必要，避免文件里堆积空条目
  if (updated.validDelta === 0 && updated.expiredDelta === 0) {
    feedbackStore.remove(itemId);
  } else {
    feedbackStore.set(itemId, updated);
  }

  return updated;
}

export function getFeedbackDeltasSnapshot(): Record<string, FeedbackDelta> {
  feedbackStore.ensureLoaded();
  const out: Record<string, FeedbackDelta> = {};
  for (const [key, value] of feedbackStore.map.entries()) {
    out[key] = { ...value };
  }
  return out;
}

/** 立即把投票增量刷到磁盘（测试与运维用） */
export function flushFeedbackDeltas(): void {
  feedbackStore.flush();
}

/** 丢弃内存并重新读盘（测试与运维用） */
export function reloadFeedbackDeltas(): void {
  feedbackStore.reload();
}

/** 当前落盘路径；关闭持久化时为空串 */
export function getFeedbackDeltasPath(): string {
  return feedbackStore.getPath();
}

const NOISE_BLOCKLIST = [
  '求推荐',
  '求助',
  '水贴',
  '出二手',
  '代充',
  '抽奖转发',
  '砍一刀',
  '拼多多助力',
];

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedResponse: { data: LiveFeedResponse; expiresAt: number } | null = null;
export function sanitizeExternalUrl(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return 'https://github.com/ZiChuanLan/freebie-radar';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback below
  }
  return 'https://github.com/ZiChuanLan/freebie-radar';
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80:') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('请输入有效的 HTTP/HTTPS 订阅链接');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('仅支持 http 或 https 协议链接');
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('仅允许标准 80/443 端口的公开订阅源');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('不允许访问本地或内网地址');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('不允许访问私有或保留网段地址');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records.length) {
    throw new Error('无法解析目标域名');
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('目标域名解析至受限内网地址，已拦截');
    }
  }

  return parsed;
}

function classifyByFreebieRadar(text: string): {
  kind: ContentKind;
  obtain: ObtainMode;
  category: RadarCategory;
  isNoise: boolean;
} {
  const lower = text.toLowerCase();

  if (NOISE_BLOCKLIST.some((kw) => lower.includes(kw))) {
    return { kind: 'info', obtain: 'conditional', category: 'software', isNoise: true };
  }

  let category: RadarCategory = 'software';
  if (/(openai|claude|gemini|deepseek|api|token|llm|ai|模型|额度)/i.test(lower)) {
    category = 'ai';
  } else if (/(epic|steam|gog|game|dlc|喜加一|游戏|playstation|xbox)/i.test(lower)) {
    category = 'game';
  } else if (/(vps|服务器|甲骨文|oracle|racknerd|主机|带宽)/i.test(lower)) {
    category = 'vps';
  } else if (/(cloudflare|vercel|aws|azure|云|对象存储|r2|cdn|域名)/i.test(lower)) {
    category = 'cloud';
  } else if (/(apple music|spotify|netflix|会员|影音|bilibili|youtube)/i.test(lower)) {
    category = 'media';
  } else if (/(github|jetbrains|开源|ide|copilot|dev|开发者)/i.test(lower)) {
    category = 'dev';
  }

  let obtain: ObtainMode = 'free';
  if (/(抽奖|raffle|giveaway key|sweepstake)/i.test(lower)) {
    obtain = 'lottery';
  } else if (/(试用|trial|体验|14天|30天)/i.test(lower)) {
    obtain = 'trial';
  } else if (/(折扣|立减|特惠|年付|拼车|¥|元起|折)/i.test(lower)) {
    obtain = 'promo';
  } else if (/(学生|教育|新用户|邀请|条件|绑卡)/i.test(lower)) {
    obtain = 'conditional';
  }

  let kind: ContentKind = 'freebie';
  if (obtain === 'promo') {
    kind = 'deal';
  } else if (/(开源|open source|github|self-hosted)/i.test(lower)) {
    kind = 'opensource';
  } else if (/(教程|指南|配置|实战|攻略)/i.test(lower)) {
    kind = 'info';
  }

  return { kind, obtain, category, isNoise: false };
}

function buildAutoTutorialSteps(
  category: RadarCategory,
  entryUrl: string,
  sourceName: string
): { steps: TutorialStep[]; precautions: string[] } {
  if (category === 'game') {
    return {
      steps: [
        {
          id: 'auto-1',
          title: `复制 ${sourceName} 限免活动直达链接`,
          detail: '微信内可能无法直接唤起外部游戏商店，建议复制下方官方地址到系统浏览器或对应客户端打开。',
          copyLabel: '复制领取链接',
          copyValue: entryUrl,
        },
        {
          id: 'auto-2',
          title: '核对 0 元状态并完成免费入库',
          detail: '登录后确认按钮显示「免费获取 / 0.00 元」，加入账户后即可永久保留在个人游戏库中。',
          tip: '如遇地区风控或频繁下单拦截，可切换 4G/5G 蜂窝网络后重试。',
        },
      ],
      precautions: [
        '限时免费活动结束后即恢复原价，建议先完成入库，后续随时下载安装。',
        '请认准官方域名登录账号，切勿在非官方跳转页输入游戏平台密码。',
      ],
    };
  }

  return {
    steps: [
      {
        id: 'auto-1',
        title: `前往 ${sourceName} 原始线索页核对活动细则`,
        detail: '复制下方链接并在外部浏览器打开，查看当前名额余量与账号适用条件。',
        copyLabel: '复制入口链接',
        copyValue: entryUrl,
      },
      {
        id: 'auto-2',
        title: '按页面指引完成领取或兑换码绑定',
        detail: '建议优先使用备用或常用邮箱完成领取，并在完成后检查是否开启了自动续订开关。',
      },
    ],
    precautions: [
      '社区实时线索时效性强，若官方页面显示已领完属正常名额耗尽。',
      '涉及试用或会员兑换的活动，请领完立即检查自动续费设置。',
    ],
  };
}

function formatRelativeAgo(dateInput?: string | number): string {
  if (!dateInput) return '刚刚捕获';
  const ts = typeof dateInput === 'number' ? dateInput : Date.parse(dateInput);
  if (Number.isNaN(ts)) return '今日实时';
  const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  return `${Math.floor(diffHr / 24)} 天前`;
}

async function fetchEpicFreeGames(): Promise<FreebieItem[]> {
  const url =
    'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=zh-CN&country=CN&allowCountries=CN';
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'ShibeiRadar/1.0' },
  });
  if (!res.ok) throw new Error(`Epic HTTP ${res.status}`);
  const json = (await res.json()) as {
    data?: {
      Catalog?: {
        searchStore?: {
          elements?: Array<{
            id?: string;
            title?: string;
            description?: string;
            productSlug?: string;
            catalogNs?: { mappings?: Array<{ pageSlug?: string }> };
            price?: {
              totalPrice?: {
                discountPrice?: number;
                originalPrice?: number;
                fmtPrice?: { originalPrice?: string };
              };
            };
            promotions?: {
              promotionalOffers?: Array<{
                promotionalOffers?: Array<{ endDate?: string }>;
              }>;
            };
          }>;
        };
      };
    };
  };

  const elements = json?.data?.Catalog?.searchStore?.elements ?? [];
  const items: FreebieItem[] = [];

  for (const el of elements) {
    const discountPrice = el.price?.totalPrice?.discountPrice;
    const activePromo = el.promotions?.promotionalOffers?.[0]?.promotionalOffers?.[0];
    if (discountPrice !== 0 || !activePromo || !el.title) continue;

    const slug = el.catalogNs?.mappings?.[0]?.pageSlug || el.productSlug || '';
    const entryUrl = sanitizeExternalUrl(
      slug ? `https://store.epicgames.com/zh-CN/p/${slug}` : 'https://store.epicgames.com/zh-CN/free-games'
    );
    const origFmt = el.price?.totalPrice?.fmtPrice?.originalPrice || '原价 ¥98';
    const numericYuan = Math.max(
      30,
      Math.round((el.price?.totalPrice?.originalPrice ?? 6800) / 100)
    );
    const endDate = activePromo.endDate ? new Date(activePromo.endDate) : null;
    const expiryText =
      endDate && !Number.isNaN(endDate.getTime())
        ? `${endDate.getMonth() + 1}月${endDate.getDate()}日截止`
        : '本周四 23:00 截止';

    const { steps, precautions } = buildAutoTutorialSteps('game', entryUrl, 'Epic Games');

    items.push({
      id: `live-epic-${el.id || items.length}`,
      title: `Epic 实时限免：《${el.title}》免费永久入库`,
      summary:
        el.description && el.description.length > 8
          ? el.description.slice(0, 88)
          : 'Epic Games Store 官方本周实时免费赠送，入库后永久保留。',
      kind: 'freebie',
      obtain: 'free',
      category: 'game',
      sourceId: 'epic-store',
      sourceName: 'Epic Games',
      sourceGroup: '游戏与软件限免',
      valueLabel: origFmt === '0' ? '限时免费' : `原价 ${origFmt}`,
      estimatedYuan: numericYuan,
      expiryText,
      expiresAt: endDate && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : undefined,
      difficulty: '入门',
      readMinutes: 2,
      publishedAgo: '实时同步',
      verifiedCount: 0,
      expiredReports: 0,
      coverImage: '/src/assets/images/guide_game_freebie_1796652890483.jpg',
      entryUrl,
      precautions,
      steps,
    });
  }

  return items.slice(0, 3);
}

async function fetchGamerPowerFreebies(): Promise<FreebieItem[]> {
  const res = await fetch('https://www.gamerpower.com/api/giveaways?sort-by=date', {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'ShibeiRadar/1.0' },
  });
  if (!res.ok) throw new Error(`GamerPower HTTP ${res.status}`);
  const list = (await res.json()) as Array<{
    id?: number;
    title?: string;
    worth?: string;
    description?: string;
    open_giveaway_url?: string;
    platforms?: string;
    end_date?: string;
    published_date?: string;
    users?: number;
    type?: string;
  }>;

  if (!Array.isArray(list)) return [];

  return list
    .filter((entry) => entry.title && entry.open_giveaway_url && entry.type !== 'Early Access')
    .slice(0, 4)
    .map((entry) => {
      const entryUrl = sanitizeExternalUrl(entry.open_giveaway_url);
      const worthNum = Number(String(entry.worth || '').replace(/[^0-9.]/g, ''));
      const estYuan = Number.isFinite(worthNum) && worthNum > 0 ? Math.round(worthNum * 7.1) : 48;
      const { steps, precautions } = buildAutoTutorialSteps('game', entryUrl, 'GamerPower');
      const parsedEnd =
        entry.end_date && entry.end_date !== 'N/A' ? Date.parse(entry.end_date) : Number.NaN;

      return {
        id: `live-gp-${entry.id}`,
        title: `${entry.title}（${entry.platforms || 'PC'} 限免）`,
        summary:
          entry.description && entry.description.length > 10
            ? entry.description.slice(0, 96)
            : 'GamerPower 雷达实时捕获的限时 100% 折扣游戏与数字礼包。',
        kind: 'freebie',
        obtain: 'free',
        category: 'game',
        sourceId: 'gamerpower',
        sourceName: 'GamerPower',
        sourceGroup: '游戏与软件限免',
        valueLabel: entry.worth && entry.worth !== 'N/A' ? `价值 ${entry.worth}` : '限时免费',
        estimatedYuan: estYuan,
        expiryText:
          entry.end_date && entry.end_date !== 'N/A'
            ? entry.end_date.slice(0, 10) + ' 截止'
            : '领完即止',
        expiresAt: !Number.isNaN(parsedEnd) ? new Date(parsedEnd).toISOString() : undefined,
        difficulty: '入门',
        readMinutes: 2,
        publishedAgo: formatRelativeAgo(entry.published_date),
        verifiedCount: 0,
        expiredReports: 0,
        entryUrl,
        precautions,
        steps,
      };
    });
}

async function fetchV2exDeals(): Promise<FreebieItem[]> {
  const res = await fetch('https://www.v2ex.com/api/topics/show.json?node_name=deals', {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'ShibeiRadar/1.0' },
  });
  if (!res.ok) throw new Error(`V2EX HTTP ${res.status}`);
  const topics = (await res.json()) as Array<{
    id?: number;
    title?: string;
    content?: string;
    url?: string;
    created?: number;
    replies?: number;
  }>;

  if (!Array.isArray(topics)) return [];

  const results: FreebieItem[] = [];
  for (const topic of topics.slice(0, 8)) {
    if (!topic.title) continue;
    const classified = classifyByFreebieRadar(`${topic.title} ${topic.content || ''}`);
    if (classified.isNoise) continue;

    const entryUrl = sanitizeExternalUrl(topic.url);
    const { steps, precautions } = buildAutoTutorialSteps(classified.category, entryUrl, 'V2EX');
    const cleanSummary = (topic.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 92);

    results.push({
      id: `live-v2ex-${topic.id}`,
      title: topic.title.trim(),
      summary: cleanSummary || '来自 V2EX 优惠信息节点的最新社区共享线索，点击查看实操指引。',
      kind: classified.kind,
      obtain: classified.obtain,
      category: classified.category,
      sourceId: 'v2ex-deals',
      sourceName: 'V2EX',
      sourceGroup: '开发者社区',
      valueLabel: classified.obtain === 'free' ? '限免 0 元' : '社区好价',
      estimatedYuan: classified.obtain === 'free' ? 45 : 30,
      expiryText: '社区实效',
      difficulty: '入门',
      readMinutes: 2,
      publishedAgo: formatRelativeAgo(topic.created ? topic.created * 1000 : undefined),
      verifiedCount: 0,
      expiredReports: 0,
      entryUrl,
      precautions,
      steps,
    });

    if (results.length >= 3) break;
  }

  return results;
}

async function fetchSelfHostedFreebieRadar(): Promise<FreebieItem[]> {
  const configuredUrl = process.env.FREEBIE_RADAR_API_URL?.trim();
  if (!configuredUrl) return [];

  const safeUrl = await assertSafePublicUrl(configuredUrl);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'ShibeiRadar/1.0',
  };
  const token = process.env.FREEBIE_RADAR_API_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(safeUrl.toString(), {
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
    headers,
  });
  if (!res.ok) throw new Error(`Custom freebie-radar HTTP ${res.status}`);

  const payload = (await res.json()) as {
    items?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
  };
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.items)
      ? payload.items
      : Array.isArray(payload.data)
        ? payload.data
        : [];

  return rows.slice(0, 8).map((row, idx) => {
    const title = String(row.title || 'freebie-radar 实时线索');
    const summary = String(row.summary || row.description || '自托管 freebie-radar 实例推送。').slice(0, 100);
    const entryUrl = sanitizeExternalUrl(String(row.url || row.link || ''));
    const classified = classifyByFreebieRadar(`${title} ${summary}`);
    const { steps, precautions } = buildAutoTutorialSteps(classified.category, entryUrl, 'freebie-radar');

    return {
      id: `live-fr-${String(row.id || idx)}`,
      title,
      summary,
      kind: classified.kind,
      obtain: classified.obtain,
      category: classified.category,
      sourceId: 'linux-do',
      sourceName: String(row.source || 'freebie-radar'),
      sourceGroup: '开发者社区',
      valueLabel: classified.obtain === 'free' ? '直接免费' : '精选好价',
      estimatedYuan: 50,
      expiryText: '实时同步',
      difficulty: '入门',
      readMinutes: 2,
      publishedAgo: formatRelativeAgo(String(row.publishedAt || row.createdAt || '')),
      verifiedCount: 0,
      expiredReports: 0,
      entryUrl,
      precautions,
      steps,
    };
  });
}

export async function getAggregatedRadarFeed(forceRefresh = false): Promise<LiveFeedResponse> {
  if (!forceRefresh && cachedResponse && Date.now() < cachedResponse.expiresAt) {
    return {
      ...cachedResponse.data,
      feedbackDeltas: getFeedbackDeltasSnapshot(),
      fromCache: true,
    };
  }

  const [epicRes, gpRes, v2exRes, selfHostedRes] = await Promise.allSettled([
    fetchEpicFreeGames(),
    fetchGamerPowerFreebies(),
    fetchV2exDeals(),
    fetchSelfHostedFreebieRadar(),
  ]);

  // 上游抓取失败时 allSettled 不会抛错，必须显式记一笔，否则源挂了没人知道
  const settledSources: Array<[string, PromiseSettledResult<unknown>]> = [
    ['epic-store', epicRes],
    ['gamerpower', gpRes],
    ['v2ex-deals', v2exRes],
    ['self-hosted', selfHostedRes],
  ];
  for (const [sourceId, result] of settledSources) {
    if (result.status === 'rejected') {
      logger.warn('upstream_source_failed', { sourceId, ...describeError(result.reason) });
    }
  }

  const liveItems: FreebieItem[] = [];
  const liveSources: LiveFeedResponse['liveSources'] = [];

  if (selfHostedRes.status === 'fulfilled' && selfHostedRes.value.length > 0) {
    liveItems.push(...selfHostedRes.value);
    liveSources.push({
      id: 'self-hosted',
      name: '自托管 freebie-radar',
      status: 'live',
      count: selfHostedRes.value.length,
    });
  }

  if (epicRes.status === 'fulfilled' && epicRes.value.length > 0) {
    liveItems.push(...epicRes.value);
    liveSources.push({
      id: 'epic-store',
      name: 'Epic Games 官方 API',
      status: 'live',
      count: epicRes.value.length,
    });
  } else {
    liveSources.push({
      id: 'epic-store',
      name: 'Epic Games 官方 API',
      status: 'fallback',
      count: 0,
    });
  }

  if (gpRes.status === 'fulfilled' && gpRes.value.length > 0) {
    liveItems.push(...gpRes.value);
    liveSources.push({
      id: 'gamerpower',
      name: 'GamerPower 限免流',
      status: 'live',
      count: gpRes.value.length,
    });
  } else {
    liveSources.push({
      id: 'gamerpower',
      name: 'GamerPower 限免流',
      status: 'fallback',
      count: 0,
    });
  }

  if (v2exRes.status === 'fulfilled' && v2exRes.value.length > 0) {
    liveItems.push(...v2exRes.value);
    liveSources.push({
      id: 'v2ex-deals',
      name: 'V2EX 优惠节点',
      status: 'live',
      count: v2exRes.value.length,
    });
  } else {
    liveSources.push({
      id: 'v2ex-deals',
      name: 'V2EX 优惠节点',
      status: 'fallback',
      count: 0,
    });
  }

  const curatedItems = FREEBIE_ITEMS.map((item) => ({
    ...item,
    dataOrigin: 'sample' as const,
  }));
  // 内置 RSS 源：46 个实测可直连的源，映射成 FreebieItem 后并入 live 列表。
  // 单独 try——这一批挂了不该把 Epic/GamerPower/V2EX 的结果一起带走。
  try {
    const builtin = await collectBuiltinFeed({ limit: 46 });
    if (builtin.items.length) {
      const mapped = builtin.items.slice(0, 80).map(toFreebieItem);
      liveItems.push(...mapped);
      liveSources.push({
        id: 'builtin-rss',
        name: '内置 RSS 源',
        status: 'live',
        count: mapped.length,
      });
    }
  } catch (error) {
    logger.warn('builtin_rss_merge_failed', { message: error instanceof Error ? error.message : 'unknown' });
  }

  const markedLiveItems = liveItems.map((item) => ({
    ...item,
    dataOrigin: 'live' as const,
  }));

  // Merge curated flagship tutorials + live captured items, preserving featured AI guide at top
  const merged = [curatedItems[0], ...markedLiveItems, ...curatedItems.slice(1)];
  const dedupedMap = new Map<string, FreebieItem>();
  for (const item of merged) {
    if (!dedupedMap.has(item.id)) {
      dedupedMap.set(item.id, item);
    }
  }

  const data: LiveFeedResponse = {
    items: Array.from(dedupedMap.values()),
    fetchedAt: new Date().toISOString(),
    liveSources,
    feedbackDeltas: getFeedbackDeltasSnapshot(),
    fromCache: false,
  };

  cachedResponse = {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return data;
}

function stripXmlTags(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function previewSafeRssFeed(
  rawUrl: string,
  sourceId: string,
  sourceName: string,
  sourceGroup: string
): Promise<FreebieItem[]> {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const res = await fetch(safeUrl.toString(), {
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
    headers: {
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
      'User-Agent': 'ShibeiRadar/1.0',
    },
  });

  if (!res.ok) {
    throw new Error(`订阅源返回状态码 ${res.status}`);
  }

  const text = (await res.text()).slice(0, 512 * 1024);
  const itemMatches = text.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];

  const parsedItems: FreebieItem[] = [];
  for (const block of itemMatches.slice(0, 5)) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch =
      block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i) ||
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch =
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) ||
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);

    const title = titleMatch ? stripXmlTags(titleMatch[1]) : '';
    if (!title) continue;

    const entryUrl = sanitizeExternalUrl(linkMatch ? stripXmlTags(linkMatch[1]) : safeUrl.toString());
    const summary = descMatch
      ? stripXmlTags(descMatch[1]).slice(0, 96)
      : `来自自定义订阅源 ${sourceName} 的最新推送。`;
    const classified = classifyByFreebieRadar(`${title} ${summary}`);
    const { steps, precautions } = buildAutoTutorialSteps(classified.category, entryUrl, sourceName);

    const stableId = createHash('sha256').update(entryUrl).digest('hex').slice(0, 24);
    parsedItems.push({
      id: `rss-${sourceId}-${stableId}`,
      title,
      summary,
      kind: classified.kind,
      obtain: classified.obtain,
      category: classified.category,
      sourceId,
      sourceName,
      sourceGroup,
      valueLabel: classified.obtain === 'free' ? '直接免费' : 'RSS 线索',
      estimatedYuan: 30,
      expiryText: '实时订阅',
      difficulty: '入门',
      readMinutes: 2,
      publishedAgo: '刚刚同步',
      verifiedCount: 0,
      dataOrigin: 'live',
      entryUrl,
      precautions,
      steps,
    });
  }

  return parsedItems;
}




