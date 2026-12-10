/**
 * 把内置 RSS 条目映射成 FreebieItem，供首页直接渲染
 *
 * RSS 里只有标题、链接、摘要、时间——没有分类、价值、获取方式、教程步骤。
 * 这些字段靠关键词规则推断，属于「尽力而为」：
 *   - 推断得出来的（免费/限免、¥ 金额、分类）直接用
 *   - 推断不出来的给安全默认值，而不是编造
 * 每个条目都带 dataOrigin: 'live'，前端据此区分真实源与样例数据。
 */

import type { BuiltinItem } from './rssCollector';
import type { FreebieItem, RadarCategory } from '../src/types/radar';

/** 分类关键词：命中越多越靠前，取最高分的那个 */
const CATEGORY_RULES: Array<{ category: RadarCategory; words: string[] }> = [
  { category: 'ai', words: ['ai', 'gpt', 'claude', 'llm', '大模型', '额度', 'token', 'openai', 'gemini', 'deepseek'] },
  { category: 'game', words: ['游戏', 'game', 'steam', 'epic', '限免', '喜加一', 'giveaway', 'dlc', 'key'] },
  { category: 'cloud', words: ['云', 'vps', '服务器', '主机', 'cdn', '对象存储', 'nas', 'docker'] },
  { category: 'software', words: ['软件', '注册码', '激活', '正版', 'license', '工具', 'app'] },
  { category: 'media', words: ['影视', '音乐', '会员', '流媒体', 'netflix', 'spotify', '视频'] },
  { category: 'dev', words: ['开发', 'api', 'sdk', 'github', '开源', '代码'] },
];

/** 明确表示「能白拿」的词 */
const FREE_WORDS = ['免费', '限免', '白嫖', '赠送', '领取', '免单', '试用', 'free', 'giveaway', '白拿'];
/** 表示「有条件」的词 */
const CONDITIONAL_WORDS = ['抽奖', '邀请', '注册送', '首月', '新用户', '条件', '达标'];

function inferCategory(text: string): RadarCategory {
  const haystack = text.toLowerCase();
  let best: { category: RadarCategory; score: number } = { category: 'software', score: 0 };

  for (const rule of CATEGORY_RULES) {
    const score = rule.words.reduce((n, w) => (haystack.includes(w) ? n + 1 : n), 0);
    if (score > best.score) best = { category: rule.category, score };
  }

  return best.category;
}

function inferObtain(text: string): 'free' | 'conditional' | 'promo' {
  const haystack = text.toLowerCase();
  if (CONDITIONAL_WORDS.some((w) => haystack.includes(w))) return 'conditional';
  if (FREE_WORDS.some((w) => haystack.includes(w))) return 'free';
  return 'promo';
}

/** 从标题里抠出金额，抠不到返回 0（不瞎猜） */
function inferYuan(text: string): number {
  const match = text.match(/[¥￥]\s*(\d+(?:\.\d+)?)/) || text.match(/(\d+(?:\.\d+)?)\s*(?:元|块)/);
  if (!match) return 0;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 && value < 100000 ? Math.round(value) : 0;
}

function formatAgo(publishedAt: number): string {
  const diff = Date.now() - publishedAt;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return `${Math.floor(days / 30)} 个月前`;
}

/** 通用三步：RSS 源没有真教程，给的是「怎么处理这条线索」而不是编造操作步骤 */
function buildSteps(item: BuiltinItem): FreebieItem['steps'] {
  return [
    {
      id: `${item.id}-s1`,
      title: '打开原始出处',
      detail: `来自 ${item.sourceName}，先看原文确认活动是否还有效。`,
      copyLabel: '原文链接',
      copyValue: item.link,
    },
    {
      id: `${item.id}-s2`,
      title: '按原文说明领取',
      detail: '不同站点的领取方式不一样，以原文为准；需要注册/邀请的属于有条件福利。',
      copyLabel: '领取入口',
      copyValue: item.link,
    },
    {
      id: `${item.id}-s3`,
      title: '记入账本',
      detail: '领完回详情页点「记入账本」，复盘页会统计这个周期的收获。',
      copyLabel: '条目 ID',
      copyValue: item.id,
    },
  ];
}

export function toFreebieItem(item: BuiltinItem): FreebieItem {
  const text = `${item.title} ${item.summary}`;
  const category = inferCategory(text);
  const obtain = inferObtain(text);
  const yuan = inferYuan(text);
  const isFree = obtain === 'free';

  return {
    id: item.id,
    title: item.title,
    summary: item.summary || `${item.sourceName} 的最新线索，点开看原文。`,
    kind: isFree ? 'freebie' : 'info',
    obtain,
    category,
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    sourceGroup: '内置 RSS 源',
    valueLabel: yuan > 0 ? `价值 ¥${yuan}` : isFree ? '免费领取' : '见原文',
    estimatedYuan: yuan,
    expiryText: '以原文为准',
    difficulty: '入门',
    readMinutes: 2,
    publishedAgo: formatAgo(item.publishedAt),
    verifiedCount: 0,
    expiredReports: 0,
    entryUrl: item.link,
    precautions: [
      '本条由 RSS 自动采集，字段（分类/价值/获取方式）是按标题推断的，可能有偏差',
      '参与前请自行确认主办方与活动真实性',
    ],
    steps: buildSteps(item),
    dataOrigin: 'live',
  };
}