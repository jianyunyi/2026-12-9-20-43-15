import type { FreebieItem, RadarCategory } from '../types/radar';
import { CATEGORY_LABELS } from '../data/freebieRadarData';

/** itemId -> ISO 领取时间 */
export type ClaimLog = Record<string, string>;

export type StatsRange = 'week' | 'lastWeek' | 'month' | 'all';

export interface DailyPoint {
  key: string;
  label: string;
  yuan: number;
  count: number;
  isToday: boolean;
}

export interface CategorySlice {
  id: string;
  label: string;
  yuan: number;
  count: number;
  pct: number;
}

export interface SourceSlice {
  name: string;
  yuan: number;
  count: number;
}

export interface PeriodStats {
  range: StatsRange;
  rangeLabel: string;
  startMs: number;
  endMs: number;
  totalYuan: number;
  count: number;
  prevTotalYuan: number;
  /** 与上一周期相比的变化百分比；上一周期为 0 时为 null */
  deltaPct: number | null;
  daily: DailyPoint[];
  categories: CategorySlice[];
  sources: SourceSlice[];
  /** 连续有领取记录的天数（含今天或截至昨天） */
  streakDays: number;
  /** 历史遗留、没有时间戳的已领条数 */
  untimedCount: number;
  /** 由历史顺序估算出时间的条数（迁移时均摊而来） */
  estimatedCount: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayKey(ms: number): string {
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function formatDateLabel(ms: number): string {
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}.${dd}`;
}

/** 解析一条领取记录的时间戳；无效返回 null */
function parseAt(raw: string | undefined): number | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

interface RangeWindow {
  start: number;
  end: number;
  prevStart: number;
  prevEnd: number;
  days: number;
  label: string;
}

/** 以「今天」为终点的滚动窗口，保证 7 日走势与周期完全一致 */
function buildWindow(range: StatsRange, nowMs: number): RangeWindow {
  const today = startOfDay(nowMs);
  const end = today + DAY_MS; // 含今天

  if (range === 'month') {
    const start = startOfDay(nowMs - 29 * DAY_MS);
    return {
      start,
      end,
      prevStart: start - 30 * DAY_MS,
      prevEnd: start,
      days: 30,
      label: `${formatDateLabel(start)} — ${formatDateLabel(today)}`,
    };
  }

  const offset = range === 'lastWeek' ? 7 : 0;
  const start = today - (6 + offset) * DAY_MS;
  return {
    start,
    end: end - offset * DAY_MS,
    prevStart: start - 7 * DAY_MS,
    prevEnd: start,
    days: 7,
    label: `${formatDateLabel(start)} — ${formatDateLabel(end - DAY_MS)}`,
  };
}

/** 有效领取记录：时间戳可解析且对应条目存在 */
function collectClaims(items: FreebieItem[], claimLog: ClaimLog) {
  const byId = new Map<string, FreebieItem>();
  for (const item of items) byId.set(item.id, item);

  const timed: Array<{ item: FreebieItem; at: number }> = [];
  let untimedCount = 0;

  for (const [itemId, raw] of Object.entries(claimLog || {})) {
    const item = byId.get(itemId);
    const at = parseAt(raw);
    if (!item) continue;
    if (at === null) {
      untimedCount += 1;
      continue;
    }
    timed.push({ item, at });
  }

  return { timed, untimedCount };
}

function sumYuanInRange(
  claims: Array<{ item: FreebieItem; at: number }>,
  start: number,
  end: number
): number {
  let total = 0;
  for (const c of claims) {
    if (c.at >= start && c.at < end) total += c.item.estimatedYuan || 0;
  }
  return total;
}

export function computePeriodStats(
  items: FreebieItem[],
  claimLog: ClaimLog,
  range: StatsRange,
  nowMs: number,
  estimatedCount = 0
): PeriodStats {
  const win = buildWindow(range, nowMs);
  const { timed, untimedCount } = collectClaims(items, claimLog);

  const inWindow = timed.filter((c) => c.at >= win.start && c.at < win.end);
  const totalYuan = inWindow.reduce((s, c) => s + (c.item.estimatedYuan || 0), 0);
  const prevTotalYuan = sumYuanInRange(timed, win.prevStart, win.prevEnd);
  const deltaPct =
    prevTotalYuan > 0 ? Math.round(((totalYuan - prevTotalYuan) / prevTotalYuan) * 1000) / 10 : null;

  // 7 日走势：以窗口最后一天为终点，从最早到最新
  const seriesDays = 7;
  const lastDayStart = startOfDay(win.end - 1);
  const daily: DailyPoint[] = [];
  for (let i = seriesDays - 1; i >= 0; i--) {
    const dayStart = lastDayStart - i * DAY_MS;
    const dayEnd = dayStart + DAY_MS;
    const bucket = timed.filter((c) => c.at >= dayStart && c.at < dayEnd);
    const yuan = bucket.reduce((s, c) => s + (c.item.estimatedYuan || 0), 0);
    const isToday = dayKey(dayStart) === dayKey(nowMs);
    daily.push({
      key: dayKey(dayStart),
      label: isToday ? '今天' : WEEKDAY_LABELS[new Date(dayStart).getDay()],
      yuan,
      count: bucket.length,
      isToday,
    });
  }

  // 分类占比
  const catMap = new Map<string, { yuan: number; count: number }>();
  for (const c of inWindow) {
    const key = c.item.category;
    const cur = catMap.get(key) || { yuan: 0, count: 0 };
    cur.yuan += c.item.estimatedYuan || 0;
    cur.count += 1;
    catMap.set(key, cur);
  }
  const categories: CategorySlice[] = Array.from(catMap.entries())
    .map(([id, v]) => ({
      id,
      label: CATEGORY_LABELS[id as RadarCategory] || id,
      yuan: v.yuan,
      count: v.count,
      pct: totalYuan > 0 ? Math.round((v.yuan / totalYuan) * 100) : 0,
    }))
    .sort((a, b) => b.yuan - a.yuan);

  // 渠道贡献
  const srcMap = new Map<string, { yuan: number; count: number }>();
  for (const c of inWindow) {
    const key = c.item.sourceName || '未知来源';
    const cur = srcMap.get(key) || { yuan: 0, count: 0 };
    cur.yuan += c.item.estimatedYuan || 0;
    cur.count += 1;
    srcMap.set(key, cur);
  }
  const sources: SourceSlice[] = Array.from(srcMap.entries())
    .map(([name, v]) => ({ name, yuan: v.yuan, count: v.count }))
    .sort((a, b) => b.yuan - a.yuan)
    .slice(0, 5);

  // 连续天数：从今天往前数，遇到空白日即停；今天没领则从昨天起算
  const activeDays = new Set(timed.map((c) => dayKey(c.at)));
  const todayKey = dayKey(nowMs);
  const yesterdayKey = dayKey(nowMs - DAY_MS);
  let cursor: number;
  if (activeDays.has(todayKey)) cursor = startOfDay(nowMs);
  else if (activeDays.has(yesterdayKey)) cursor = startOfDay(nowMs - DAY_MS);
  else cursor = -1;

  let streakDays = 0;
  while (cursor > 0 && activeDays.has(dayKey(cursor))) {
    streakDays += 1;
    cursor -= DAY_MS;
  }

  return {
    range,
    rangeLabel: win.label,
    startMs: win.start,
    endMs: win.end,
    totalYuan,
    count: inWindow.length,
    prevTotalYuan,
    deltaPct,
    daily,
    categories,
    sources,
    streakDays,
    untimedCount,
    estimatedCount,
  };
}

/** 把没有时间戳的历史已领条目补齐（用于迁移），返回新的 claimLog
 *
 * 按 claimedIds 的存储顺序（最早领取在前）均摊到过去 N 天：
 * 最后一条落在今天，第一条落在 N-1 天前，每天最多一条，
 * N 取历史条数并上限 30 天。所有估算时间落在当天 12:00。
 */
export function backfillClaimLog(
  claimedIds: string[],
  claimLog: ClaimLog,
  atMs: number,
  maxDays = 30
): { claimLog: ClaimLog; added: number; addedIds: string[] } {
  const next: ClaimLog = { ...claimLog };
  const missing = claimedIds.filter((id) => id && !next[id]);
  if (missing.length === 0) return { claimLog: next, added: 0, addedIds: [] };

  const total = missing.length;
  const span = Math.min(Math.max(total, 1), maxDays) - 1; // 跨度天数
  const base = new Date(atMs);

  for (let i = 0; i < total; i += 1) {
    const rank = total - 1 - i; // 0 = 最新一条
    const dayOffset = total === 1 ? 0 : Math.round((rank * span) / (total - 1));
    const d = new Date(base);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - dayOffset);
    next[missing[i]] = d.toISOString();
  }

  return { claimLog: next, added: total, addedIds: missing };
}

