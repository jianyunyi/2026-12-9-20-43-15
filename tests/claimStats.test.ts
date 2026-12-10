import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backfillClaimLog, computePeriodStats, type ClaimLog } from '../src/utils/claimStats.ts';
import type { FreebieItem } from '../src/types/radar.ts';

const DAY = 86_400_000;

function item(id: string, yuan: number, category: FreebieItem['category'], source: string): FreebieItem {
  return {
    id,
    title: id,
    summary: '',
    kind: 'freebie',
    obtain: 'free',
    category,
    sourceId: 's',
    sourceGroup: 'g',
    sourceName: source,
    valueLabel: `¥${yuan}`,
    estimatedYuan: yuan,
    expiryText: '',
    difficulty: '入门',
    readMinutes: 1,
    publishedAgo: '',
    verifiedCount: 0,
    expiredReports: 0,
    entryUrl: '',
    precautions: [],
    steps: [],
  } as FreebieItem;
}

const items = [
  item('a', 140, 'ai', 'Linux.do'),
  item('b', 248, 'game', 'Epic Games'),
  item('c', 720, 'vps', 'NodeSeek'),
  item('d', 96, 'cloud', 'Cloudflare'),
  item('e', 500, 'software', 'V2EX'),
];

const now = Date.now();
const iso = (daysAgo: number) => new Date(now - daysAgo * DAY - 3600_000).toISOString();

describe('claimStats 周期统计', () => {
  const log: ClaimLog = { a: iso(0), b: iso(0), c: iso(3), d: iso(8), e: 'not-a-date' };

  const week = computePeriodStats(items, log, 'week', now);
  const lastWeek = computePeriodStats(items, log, 'lastWeek', now);
  const month = computePeriodStats(items, log, 'month', now);

  it('本周汇总正确', () => {
    assert.equal(week.totalYuan, 1108);
    assert.equal(week.count, 3);
  });

  it('上周窗口不重叠', () => {
    assert.equal(lastWeek.totalYuan, 96);
    assert.equal(lastWeek.count, 1);
  });

  it('本月包含两周区间', () => {
    assert.equal(month.totalYuan, 1204);
  });

  it('环比基于上一周期', () => {
    assert.equal(week.prevTotalYuan, 96);
    assert.equal(week.deltaPct, 1054.2);
  });

  it('无上一周期数据时环比为 null', () => {
    const stats = computePeriodStats(items, { a: iso(0) }, 'week', now);
    assert.equal(stats.deltaPct, null);
  });

  it('非法时间戳计入未计时而不是丢失', () => {
    assert.equal(week.untimedCount, 1);
  });

  it('分类与渠道按金额降序', () => {
    assert.equal(week.categories[0].id, 'vps');
    assert.equal(week.sources[0].name, 'NodeSeek');
    const totalPct = week.categories.reduce((s, c) => s + c.pct, 0);
    assert.ok(Math.abs(totalPct - 100) <= 1, `百分比合计应约为 100，实际 ${totalPct}`);
  });

  it('7 日序列长度为 7 且末位是今天', () => {
    assert.equal(week.daily.length, 7);
    assert.equal(week.daily[6].isToday, true);
  });

  it('连续天数从今天或昨天起算', () => {
    assert.equal(week.streakDays, 1);
    const threeDays = computePeriodStats(items, { a: iso(0), b: iso(1), c: iso(2) }, 'week', now);
    assert.equal(threeDays.streakDays, 3);
  });

  it('未知条目不计入统计', () => {
    const stats = computePeriodStats(items, { ...log, ghost: iso(0) }, 'week', now);
    assert.equal(stats.totalYuan, week.totalYuan);
  });
});

describe('backfillClaimLog 历史均摊', () => {
  const daysAgo = (value: string) => {
    const a = new Date(value);
    const b = new Date(now);
    a.setHours(0, 0, 0, 0);
    b.setHours(0, 0, 0, 0);
    return Math.round((b.getTime() - a.getTime()) / DAY);
  };

  it('按存储顺序每天一条，末位落在今天', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const { claimLog, added } = backfillClaimLog(ids, {}, now);
    assert.equal(added, 5);
    assert.deepEqual(
      ids.map((id) => daysAgo(claimLog[id])),
      [4, 3, 2, 1, 0]
    );
  });

  it('单条落在今天', () => {
    const { claimLog } = backfillClaimLog(['only'], {}, now);
    assert.equal(daysAgo(claimLog['only']), 0);
  });

  it('已有时间戳不被覆盖', () => {
    const fixed = new Date(now - 3 * DAY).toISOString();
    const { claimLog, added } = backfillClaimLog(['x', 'y'], { x: fixed }, now);
    assert.equal(claimLog['x'], fixed);
    assert.equal(added, 1);
  });

  it('超过 30 条时限幅在 30 天内', () => {
    const ids = Array.from({ length: 40 }, (_, i) => `i${i}`);
    const { claimLog, added } = backfillClaimLog(ids, {}, now);
    const offsets = ids.map((id) => daysAgo(claimLog[id]));
    assert.equal(added, 40);
    assert.equal(Math.max(...offsets), 29);
    assert.equal(Math.min(...offsets), 0);
  });

  it('空数组不产生记录', () => {
    assert.equal(backfillClaimLog([], {}, now).added, 0);
  });
});