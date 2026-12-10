/**
 * 搜索热词聚合（进程内 + JSON 持久化）
 *
 * 落盘细节见 server/jsonPersistence.ts（惰性加载、防抖、原子写、损坏降级）。
 * 本模块只负责业务语义：归一化、窗口过滤、排序、上限淘汰。
 */

import { createPersistentStore } from './jsonPersistence';

export interface HotKeyword {
  query: string;
  count: number;
}

interface Entry {
  display: string;
  count: number;
  lastAt: number;
}

/** 热词统计窗口：7 天 */
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** 单个词条最大长度 */
const MAX_LEN = 24;

/** 至少包含一个字母、数字或中日韩字符，过滤纯标点 / 纯符号 */
const MEANINGFUL = /[\p{L}\p{N}]/u;

const store = createPersistentStore<Entry>({
  fileName: 'search-insights.json',
  maxEntries: 500,
  hydrate: (raw) => {
    if (!Array.isArray(raw)) return null;
    const cutoff = Date.now() - WINDOW_MS;
    const out: Array<[string, Entry]> = [];

    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const display = typeof rec.display === 'string' ? rec.display.trim() : '';
      const count = typeof rec.count === 'number' && rec.count > 0 ? rec.count : 0;
      const lastAt = typeof rec.lastAt === 'number' ? rec.lastAt : 0;
      if (!display || count <= 0) continue;
      // 加载时顺手丢弃过期词条，文件不会无限增长
      if (!Number.isFinite(lastAt) || lastAt < cutoff) continue;
      const key =
        typeof rec.key === 'string' && rec.key ? rec.key : display.toLowerCase();
      out.push([key, { display, count, lastAt }]);
    }

    return out;
  },
  serialize: (entries) =>
    entries.map(([key, entry]) => ({
      key,
      display: entry.display,
      count: entry.count,
      lastAt: entry.lastAt,
    })),
});

function normalize(raw: unknown): { key: string; display: string } | null {
  if (typeof raw !== 'string') return null;
  const display = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
  if (!display) return null;
  if (!MEANINGFUL.test(display)) return null;
  return { key: display.toLowerCase(), display };
}

/** 记录一次搜索；返回是否被接受 */
export function recordSearchQuery(raw: unknown): boolean {
  const normalized = normalize(raw);
  if (!normalized) return false;

  store.ensureLoaded();
  const now = Date.now();
  const existing = store.map.get(normalized.key);

  store.set(normalized.key, {
    display: existing?.display ?? normalized.display,
    count: (existing?.count ?? 0) + 1,
    lastAt: now,
  });

  return true;
}

/** 取窗口内热度最高的 N 个词 */
export function getHotKeywords(limit = 6): HotKeyword[] {
  store.ensureLoaded();
  const safeLimit = Math.max(1, Math.min(Math.floor(limit) || 6, 20));
  const cutoff = Date.now() - WINDOW_MS;

  return Array.from(store.map.values())
    .filter((entry) => entry.lastAt >= cutoff)
    .sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
    .slice(0, safeLimit)
    .map((entry) => ({ query: entry.display, count: entry.count }));
}

/** 立即落盘（测试与运维用） */
export function flushSearchStats(): void {
  store.flush();
}

/** 清空内存统计（不删文件） */
export function resetSearchStats(): void {
  store.resetMemory();
}

/** 丢弃内存并重新读盘 */
export function reloadSearchStatsFromDisk(): void {
  store.reload();
}

/** 统计规模，便于健康检查观察 */
export function getSearchStatsSize(): number {
  store.ensureLoaded();
  return store.map.size;
}

/** 当前使用的落盘路径，便于运维定位 */
export function getSearchStatsPath(): string {
  return store.getPath();
}