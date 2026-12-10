/**
 * LINUX DO 采集器（经 FlareSolverr）
 *
 * linux.do 是上游 freebie-radar 最有价值的一批源（福利羊毛、资源荟萃、开发调优、
 * 前沿快讯、国产替代），但它挂在 Cloudflare 后面，普通 fetch 一律拿到挑战页。
 *
 * 版块 id 与上游 SEEDS 保持一致：
 *   36 福利羊毛 / 14 资源荟萃 / 4 开发调优 / 34 前沿快讯 / 98 国产替代
 */

import { logger } from './logger';
import { isFlareSolverrConfigured, solveAndFetch } from './flareSolverr';

export interface LinuxdoItem {
  id: string;
  title: string;
  link: string;
  summary: string;
  publishedAt: number;
  sourceId: string;
  sourceName: string;
}

export interface LinuxdoSourceStatus {
  id: string;
  name: string;
  categoryId: number;
  status: 'live' | 'empty' | 'failed';
  count: number;
  ms: number;
  reason?: string;
}

export interface LinuxdoResult {
  fetchedAt: number;
  cached: boolean;
  items: LinuxdoItem[];
  sources: LinuxdoSourceStatus[];
  solverConfigured: boolean;
}

const CATEGORIES: Array<{ id: string; name: string; categoryId: number }> = [
  { id: 'linuxdo-welfare', name: 'LINUX DO · 福利羊毛', categoryId: 36 },
  { id: 'linuxdo-resource', name: 'LINUX DO · 资源荟萃', categoryId: 14 },
  { id: 'linuxdo-develop', name: 'LINUX DO · 开发调优', categoryId: 4 },
  { id: 'linuxdo-news', name: 'LINUX DO · 前沿快讯', categoryId: 34 },
  { id: 'linuxdo-domestic', name: 'LINUX DO · 国产替代', categoryId: 98 },
];

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_ITEMS = 20;

let cache: { at: number; result: LinuxdoResult } | null = null;

interface TopicListPayload {
  topic_list?: {
    topics?: Array<{
      id?: number;
      title?: string;
      slug?: string;
      created_at?: string;
      excerpt?: string;
      posts_count?: number;
    }>;
  };
}

export function parseTopics(raw: string, source: { id: string; name: string }): LinuxdoItem[] {
  let payload: TopicListPayload;
  try {
    payload = JSON.parse(raw) as TopicListPayload;
  } catch {
    return [];
  }

  const topics = payload.topic_list?.topics;
  if (!Array.isArray(topics)) return [];

  const items: LinuxdoItem[] = [];

  for (const topic of topics.slice(0, MAX_ITEMS)) {
    const title = (topic.title || '').trim();
    if (!title || !topic.id) continue;

    const slug = topic.slug || 'topic';
    items.push({
      id: `${source.id}:${topic.id}`,
      title: title.slice(0, 180),
      link: `https://linux.do/t/${slug}/${topic.id}`,
      summary: (topic.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 240),
      publishedAt: topic.created_at ? Date.parse(topic.created_at) || Date.now() : Date.now(),
      sourceId: source.id,
      sourceName: source.name,
    });
  }

  return items;
}

async function fetchCategory(
  source: { id: string; name: string; categoryId: number }
): Promise<{ items: LinuxdoItem[]; status: LinuxdoSourceStatus }> {
  const startedAt = Date.now();
  const url = `https://linux.do/c/${source.categoryId}/l/latest.json?order=created`;

  try {
    const raw = await solveAndFetch(url);
    const items = parseTopics(raw, source);

    return {
      items,
      status: {
        id: source.id,
        name: source.name,
        categoryId: source.categoryId,
        status: items.length ? 'live' : 'empty',
        count: items.length,
        ms: Date.now() - startedAt,
      },
    };
  } catch (error) {
    return {
      items: [],
      status: {
        id: source.id,
        name: source.name,
        categoryId: source.categoryId,
        status: 'failed',
        count: 0,
        ms: Date.now() - startedAt,
        reason: error instanceof Error ? error.message.slice(0, 120) : 'error',
      },
    };
  }
}

export async function collectLinuxdo(options: { force?: boolean; limit?: number } = {}): Promise<LinuxdoResult> {
  const { force = false, limit } = options;
  const solverConfigured = isFlareSolverrConfigured();

  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return { ...cache.result, cached: true };
  }

  if (!solverConfigured) {
    return {
      fetchedAt: Date.now(),
      cached: false,
      items: [],
      sources: [],
      solverConfigured: false,
    };
  }

  // 串行：FlareSolverr 是单浏览器实例，并发打过去会互相抢
  const selected = CATEGORIES.slice(0, limit ?? CATEGORIES.length);
  const items: LinuxdoItem[] = [];
  const statuses: LinuxdoSourceStatus[] = [];

  for (const category of selected) {
    const { items: got, status } = await fetchCategory(category);
    statuses.push(status);
    items.push(...got);
  }

  items.sort((a, b) => b.publishedAt - a.publishedAt);

  const result: LinuxdoResult = {
    fetchedAt: Date.now(),
    cached: false,
    items,
    sources: statuses,
    solverConfigured,
  };

  logger.info('linuxdo_collected', {
    sources: selected.length,
    live: statuses.filter((s) => s.status === 'live').length,
    items: items.length,
  });

  cache = { at: Date.now(), result };
  return result;
}

export function resetLinuxdoCache(): void {
  cache = null;
}