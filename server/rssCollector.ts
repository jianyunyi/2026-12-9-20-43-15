/**
 * 内置 RSS 采集器
 *
 * 只抓「实测可直连」且「上游默认启用」的那批源（config/sources-reachable.json
 * 由 scripts/probe-sources.mjs 生成）。不按目录全量开抓——上游文档已记录，
 * 国内家宽访问 rsshub / Telegram / linux.do 会直接超时，全量开只会拖慢整体响应。
 *
 * 解析不引入 XML 依赖：RSS/Atom 的字段提取用正则足够，且能容忍现实中大量
 * 不规范 feed（未闭合 CDATA、缺 xmlns、HTML 混排）。真需要严格解析再上库。
 *
 * 带 5 分钟缓存：首页刷新不该每次都打 40 多个站点。
 */

import fs from 'node:fs';
import path from 'node:path';
import { logger } from './logger';
import { fetchViaRelay, isRelayConfigured, isRelayOnly } from './relayClient';

export interface BuiltinItem {
  id: string;
  title: string;
  link: string;
  summary: string;
  publishedAt: number;
  sourceId: string;
  sourceName: string;
}

export interface BuiltinSourceStatus {
  id: string;
  name: string;
  status: 'live' | 'empty' | 'failed';
  /** 本次是从本地直连还是经 Cloudflare 中转 */
  via: 'direct' | 'relay';
  count: number;
  ms: number;
  reason?: string;
}

export interface BuiltinFeedResult {
  fetchedAt: number;
  cached: boolean;
  items: BuiltinItem[];
  sources: BuiltinSourceStatus[];
  enabledTotal: number;
  availableTotal: number;
}

interface ReachableEntry {
  id: string;
  name: string;
  enabled: boolean;
  url: string;
}

interface ReachableFile {
  probedAt: string;
  reachable: ReachableEntry[];
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const CONCURRENCY = 6;
const MAX_ITEMS_PER_SOURCE = 12;
const MAX_SUMMARY = 240;

let cache: { at: number; result: BuiltinFeedResult } | null = null;

function reachablePath(): string {
  return path.join(process.cwd(), 'config', 'sources-reachable.json');
}

/** 读取可直连清单；文件缺失返回空（不影响服务启动） */
export function loadReachable(): ReachableEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(reachablePath(), 'utf8')) as ReachableFile;
    return Array.isArray(raw.reachable) ? raw.reachable.filter((e) => e && e.id && e.url) : [];
  } catch {
    return [];
  }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function pickTag(block: string, tags: string[]): string {
  for (const tag of tags) {
    const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
    const m = block.match(re);
    if (m) {
      const value = m[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
      if (value) return value;
    }
  }
  return '';
}

function pickLink(block: string): string {
  const plain = pickTag(block, ['link']);
  if (plain && /^https?:\/\//i.test(plain)) return plain;
  const href = block.match(/<link[^>]*href=["']([^"']+)["']/i);
  return href ? href[1] : '';
}

function parseDate(block: string): number {
  const raw = pickTag(block, ['pubDate', 'published', 'updated', 'dc:date', 'lastBuildDate']);
  if (!raw) return Date.now();
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : Date.now();
}

/** 从 feed 文本里解析条目 */
export function parseFeed(xml: string, source: { id: string; name: string }): BuiltinItem[] {
  const blocks = [
    ...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi),
    ...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi),
  ].map((m) => m[0]);

  const items: BuiltinItem[] = [];

  for (const block of blocks.slice(0, MAX_ITEMS_PER_SOURCE)) {
    const title = stripTags(pickTag(block, ['title']));
    const link = pickLink(block);
    if (!title || !link) continue;

    const rawSummary =
      pickTag(block, ['description', 'summary', 'content:encoded', 'content']) || '';
    const summary = stripTags(rawSummary).slice(0, MAX_SUMMARY);

    items.push({
      id: `${source.id}:${link}`,
      title: title.slice(0, 180),
      link,
      summary,
      publishedAt: parseDate(block),
      sourceId: source.id,
      sourceName: source.name,
    });
  }

  return items;
}

/** 本地直连抓取；失败抛错，由调用方决定是否回退中转 */
async function fetchDirect(url: string): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; shibei-radar/1.0)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    },
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchOne(entry: ReachableEntry): Promise<{ items: BuiltinItem[]; status: BuiltinSourceStatus }> {
  const startedAt = Date.now();
  const relayReady = isRelayConfigured();
  let via: 'direct' | 'relay' = 'direct';
  let directError: unknown = null;

  // 1) 直连（除非配了 RELAY_ONLY）
  if (!isRelayOnly()) {
    try {
      const xml = await fetchDirect(entry.url);
      const items = parseFeed(xml, entry);
      return {
        items,
        status: {
          id: entry.id,
          name: entry.name,
          status: items.length ? 'live' : 'empty',
          via,
          count: items.length,
          ms: Date.now() - startedAt,
        },
      };
    } catch (error) {
      directError = error;
    }
  }

  // 2) 直连失败 → 回退 Cloudflare 中转
  if (relayReady) {
    try {
      const xml = await fetchViaRelay(entry.url);
      const items = parseFeed(xml, entry);
      via = 'relay';
      return {
        items,
        status: {
          id: entry.id,
          name: entry.name,
          status: items.length ? 'live' : 'empty',
          via,
          count: items.length,
          ms: Date.now() - startedAt,
        },
      };
    } catch (relayError) {
      const relayReason = relayError instanceof Error ? relayError.message : 'relay_error';
      const directReason = directError instanceof Error ? directError.name : 'skipped';
      return {
        items: [],
        status: {
          id: entry.id,
          name: entry.name,
          status: 'failed',
          via: 'relay',
          count: 0,
          ms: Date.now() - startedAt,
          reason: `直连 ${directReason} / 中转 ${relayReason}`,
        },
      };
    }
  }

  // 没有配中转，直连的结果就是最终结果
  const reason = directError instanceof Error ? directError.name : 'error';
  return {
    items: [],
    status: { id: entry.id, name: entry.name, status: 'failed', via: 'direct', count: 0, ms: Date.now() - startedAt, reason },
  };
}

export interface CollectOptions {
  /** 只用上游默认启用的源（默认 false：实测可直连的 46 个全用） */
  onlyEnabled?: boolean;
  /** 忽略缓存强制重抓 */
  force?: boolean;
  /** 最多抓几个源（用于压测/降级） */
  limit?: number;
}

export async function collectBuiltinFeed(options: CollectOptions = {}): Promise<BuiltinFeedResult> {
  const { onlyEnabled = false, force = false, limit } = options;

  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return { ...cache.result, cached: true };
  }

  const all = loadReachable();
  const selected = (onlyEnabled ? all.filter((e) => e.enabled) : all).slice(0, limit ?? all.length);

  const statuses: BuiltinSourceStatus[] = [];
  const items: BuiltinItem[] = [];

  let cursor = 0;
  const worker = async () => {
    while (cursor < selected.length) {
      const index = cursor;
      cursor += 1;
      const { items: got, status } = await fetchOne(selected[index]);
      statuses.push(status);
      items.push(...got);
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, selected.length || 1) }, worker));

  items.sort((a, b) => b.publishedAt - a.publishedAt);

  const result: BuiltinFeedResult = {
    fetchedAt: Date.now(),
    cached: false,
    items,
    sources: statuses.sort((a, b) => b.count - a.count),
    enabledTotal: selected.length,
    availableTotal: all.length,
  };

  const live = statuses.filter((s) => s.status === 'live').length;
  logger.info('builtin_rss_collected', {
    sources: selected.length,
    live,
    items: items.length,
  });

  cache = { at: Date.now(), result };
  return result;
}

/** 供测试与运维使用 */
export function resetBuiltinCache(): void {
  cache = null;
}