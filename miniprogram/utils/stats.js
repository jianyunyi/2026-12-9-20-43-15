/**
 * 拾贝雷达 · 周期统计引擎（原生小程序版）
 * 与 src/utils/claimStats.ts 同一套算法，保证两端口径一致。
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
const CLAIM_LOG_KEY = 'shibei_claim_log';
const ESTIMATE_KEY = 'shibei_claim_estimate';

const CATEGORY_LABELS = {
  ai: 'AI 额度',
  vps: 'VPS 主机',
  game: '限免游戏',
  software: '软件授权',
  media: '影音会员',
  cloud: '云服务',
  dev: '开发工具',
};

function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatDateLabel(ms) {
  const d = new Date(ms);
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

function parseAt(raw) {
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/* ---------------- 领取时间戳存储 ---------------- */

function getClaimLog() {
  const saved = wx.getStorageSync(CLAIM_LOG_KEY);
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
}

function saveClaimLog(log) {
  wx.setStorageSync(CLAIM_LOG_KEY, log || {});
}

/** 标记领取：写入当前时间 */
function recordClaim(itemId, atMs) {
  const log = getClaimLog();
  log[itemId] = new Date(atMs || Date.now()).toISOString();
  saveClaimLog(log);
  return log;
}

/** 取消领取：移除时间戳 */
function removeClaim(itemId) {
  const log = getClaimLog();
  delete log[itemId];
  saveClaimLog(log);
  return log;
}

/** 升级迁移：没有时间戳的历史已领条目，按存储顺序均摊到过去 N 天
 *
 * 最后一条落在今天，第一条落在 N-1 天前，每天最多一条，N 上限 30 天；
 * 估算时间统一落在当天 12:00。
 */
function syncClaimLog(claimedIds, atMs, maxDays) {
  const log = getClaimLog();
  const limit = maxDays || 30;
  const missing = (claimedIds || []).filter((id) => id && !log[id]);
  if (missing.length === 0) return { log, added: 0 };

  const total = missing.length;
  const span = Math.min(Math.max(total, 1), limit) - 1;
  const base = new Date(atMs || Date.now());

  for (let i = 0; i < total; i += 1) {
    const rank = total - 1 - i; // 0 = 最新一条
    const dayOffset = total === 1 ? 0 : Math.round((rank * span) / (total - 1));
    const d = new Date(base.getTime());
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - dayOffset);
    log[missing[i]] = d.toISOString();
  }

  saveClaimLog(log);
  wx.setStorageSync(ESTIMATE_KEY, { count: total, ids: missing });
  return { log, added: total, addedIds: missing };
}

/** 迁移估算的元信息：{ count, ids }，兼容早期只存数字 */
function getEstimatedMeta() {
  const raw = wx.getStorageSync(ESTIMATE_KEY);
  if (typeof raw === 'number') return { count: raw > 0 ? raw : 0, ids: [] };
  if (raw && typeof raw === 'object') {
    return {
      count: typeof raw.count === 'number' ? raw.count : 0,
      ids: Array.isArray(raw.ids) ? raw.ids : [],
    };
  }
  return { count: 0, ids: [] };
}

/** 迁移估算出的条数（用于界面上标注口径） */
function getEstimatedCount() {
  return getEstimatedMeta().count;
}

/* ---------------- 统计计算 ---------------- */

function buildWindow(range, nowMs) {
  const today = startOfDay(nowMs);
  const end = today + DAY_MS;

  if (range === 'month') {
    const start = startOfDay(nowMs - 29 * DAY_MS);
    return {
      start,
      end,
      prevStart: start - 30 * DAY_MS,
      prevEnd: start,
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
    label: `${formatDateLabel(start)} — ${formatDateLabel(end - DAY_MS)}`,
  };
}

function collectClaims(items, claimLog) {
  const byId = {};
  (items || []).forEach((it) => {
    byId[it.id] = it;
  });

  const timed = [];
  let untimedCount = 0;
  const log = claimLog || {};

  Object.keys(log).forEach((itemId) => {
    const item = byId[itemId];
    if (!item) return;
    const at = parseAt(log[itemId]);
    if (at === null) {
      untimedCount += 1;
      return;
    }
    timed.push({ item, at });
  });

  return { timed, untimedCount };
}

function sumYuanInRange(claims, start, end) {
  let total = 0;
  claims.forEach((c) => {
    if (c.at >= start && c.at < end) total += c.item.estimatedYuan || 0;
  });
  return total;
}

function computePeriodStats(items, claimLog, range, nowMs, estimatedCount) {
  const win = buildWindow(range, nowMs);
  const collected = collectClaims(items, claimLog);
  const timed = collected.timed;
  const untimedCount = collected.untimedCount;

  const inWindow = timed.filter((c) => c.at >= win.start && c.at < win.end);
  const totalYuan = inWindow.reduce((s, c) => s + (c.item.estimatedYuan || 0), 0);
  const prevTotalYuan = sumYuanInRange(timed, win.prevStart, win.prevEnd);
  const deltaPct =
    prevTotalYuan > 0
      ? Math.round(((totalYuan - prevTotalYuan) / prevTotalYuan) * 1000) / 10
      : null;

  // 7 日走势
  const lastDayStart = startOfDay(win.end - 1);
  const daily = [];
  for (let i = 6; i >= 0; i--) {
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
  const catMap = {};
  inWindow.forEach((c) => {
    const key = c.item.category;
    if (!catMap[key]) catMap[key] = { yuan: 0, count: 0 };
    catMap[key].yuan += c.item.estimatedYuan || 0;
    catMap[key].count += 1;
  });
  const categories = Object.keys(catMap)
    .map((id) => ({
      id,
      label: CATEGORY_LABELS[id] || id,
      yuan: catMap[id].yuan,
      count: catMap[id].count,
      pct: totalYuan > 0 ? Math.round((catMap[id].yuan / totalYuan) * 100) : 0,
    }))
    .sort((a, b) => b.yuan - a.yuan);

  // 渠道贡献
  const srcMap = {};
  inWindow.forEach((c) => {
    const key = c.item.sourceName || '未知来源';
    if (!srcMap[key]) srcMap[key] = { yuan: 0, count: 0 };
    srcMap[key].yuan += c.item.estimatedYuan || 0;
    srcMap[key].count += 1;
  });
  const sources = Object.keys(srcMap)
    .map((name) => ({ name, yuan: srcMap[name].yuan, count: srcMap[name].count }))
    .sort((a, b) => b.yuan - a.yuan)
    .slice(0, 5);

  // 连续天数
  const activeDays = {};
  timed.forEach((c) => {
    activeDays[dayKey(c.at)] = true;
  });
  const todayKey = dayKey(nowMs);
  const yesterdayKey = dayKey(nowMs - DAY_MS);
  let cursor;
  if (activeDays[todayKey]) cursor = startOfDay(nowMs);
  else if (activeDays[yesterdayKey]) cursor = startOfDay(nowMs - DAY_MS);
  else cursor = -1;

  let streakDays = 0;
  while (cursor > 0 && activeDays[dayKey(cursor)]) {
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
    estimatedCount: estimatedCount || 0,
  };
}

module.exports = {
  getClaimLog,
  saveClaimLog,
  recordClaim,
  removeClaim,
  syncClaimLog,
  getEstimatedCount,
  getEstimatedMeta,
  computePeriodStats,
  dayKey,
  startOfDay,
};


