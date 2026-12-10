import React from 'react';
import { RefreshCw, Share2 } from 'lucide-react';
import type { PeriodStats, StatsRange } from '../../utils/claimStats';
import { CountUp } from './CountUp';

interface StatsViewProps {
  stats: PeriodStats;
  range: StatsRange;
  onChangeRange: (range: StatsRange) => void;
  onShare: () => void;
  onReestimate: () => void;
}

const RANGE_TABS: Array<{ id: StatsRange; label: string }> = [
  { id: 'week', label: '本周' },
  { id: 'lastWeek', label: '上周' },
  { id: 'month', label: '本月' },
];

export const StatsView: React.FC<StatsViewProps> = ({
  stats,
  range,
  onChangeRange,
  onShare,
  onReestimate,
}) => {
  const maxYuan = Math.max(...stats.daily.map((d) => d.yuan), 1);
  const isEmpty = stats.count === 0;
  const goal = range === 'month' ? 5000 : 1800;
  const goalPct = Math.min(100, Math.round((stats.totalYuan / goal) * 100));
  const deltaText =
    stats.deltaPct === null
      ? stats.prevTotalYuan === 0
        ? '上期无记录'
        : `上期 ¥${stats.prevTotalYuan}`
      : `${stats.deltaPct >= 0 ? '+' : ''}${stats.deltaPct}%`;

  const handleReestimate = () => {
    const ok = window.confirm(
      '将按领取顺序把历史记录重新摊到过去若干天。\n真实记录的时间戳会保留，只重排之前估算的条目。'
    );
    if (ok) onReestimate();
  };

  return (
    <div className="relative px-3.5 pt-3 pb-28">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[230px] mp-veil"
        aria-hidden="true"
      />

      <div className="relative space-y-4">
        {/* 页头 */}
        <header className="g-enter flex items-start justify-between gap-3">
          <div>
            <p className="text-[10.5px] font-medium uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              {stats.rangeLabel}
            </p>
            <h1 className="mt-3 text-[23px] font-black leading-[1.24] tracking-[-0.015em] text-[var(--ink-strong)]">
              周期复盘
            </h1>
          </div>
          <button
            type="button"
            onClick={onShare}
            aria-label="分享复盘数据"
            className="mt-1 w-9 h-9 rounded-full border border-[#e6e2da] flex items-center justify-center text-[var(--ink-secondary)] cursor-pointer g-press"
          >
            <Share2 className="w-4 h-4" strokeWidth={1.7} />
          </button>
        </header>

        {/* 区间切换 */}
        <div className="g-enter mp-d1 grid grid-cols-3 gap-1 p-1.5 rounded-full bg-[#f2f0eb]">
          {RANGE_TABS.map((tab) => {
            const active = range === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeRange(tab.id)}
                className={`min-h-[34px] rounded-full text-[12.5px] transition-all duration-300 cursor-pointer g-press ${
                  active
                    ? 'bg-[#ff6b2c] text-white font-extrabold shadow-[0_4px_0_rgba(0,0,0,0.14)]'
                    : 'text-[var(--ink-muted)] font-bold'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 总额卡 */}
        <section
          className="g-enter mp-d2 rounded-[24px] px-4 py-4 text-white"
          style={{
            background:
              'radial-gradient(circle at 22% -20%, rgba(255,255,255,.55) 0%, rgba(255,255,255,0) 46%), linear-gradient(155deg, #ff8f5a 0%, #ff6b2c 46%, #ef4f12 100%)',
            borderBottom: '6px solid #cc420d',
          }}
        >
          <p className="text-[11px] font-extrabold text-white/85">累计省下</p>
          <div className="mt-1 flex items-baseline gap-2">
            <b className="text-[34px] font-black leading-none tracking-[-0.03em] font-mono-num">
              <span className="text-[17px] font-bold text-white/80 mr-0.5">¥</span>
              <CountUp value={stats.totalYuan} />
            </b>
            <span
              className={`text-[12px] font-extrabold ${
                stats.deltaPct !== null && stats.deltaPct < 0 ? 'text-white/85' : 'text-[#ffe066]'
              }`}
            >
              {deltaText}
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] font-bold text-white/85">
            <span>
              本{range === 'month' ? '月' : '周'}目标 ¥{goal.toLocaleString('en-US')}
            </span>
            <span className="font-mono-num">{stats.count} 项已领</span>
          </div>
          <div className="mt-1.5 h-[6px] rounded-full bg-white/30 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#ffe066] transition-all duration-700"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </section>

        {isEmpty ? (
          <div className="g-enter rounded-[18px] border border-[#f4f1ea] bg-[var(--surface)] px-6 py-12 text-center">
            <div className="w-10 h-px mx-auto mb-4 bg-[var(--oat-deep)]" aria-hidden="true" />
            <p className="text-[15px] font-extrabold text-[var(--ink-primary)]">
              这个周期还没有领取记录
            </p>
            <p className="mt-1.5 text-[11.5px] leading-[1.6] text-[var(--ink-muted)]">
              在任意教程页点击「标记已领取」，这里会自动生成趋势与占比
            </p>
            {stats.untimedCount > 0 && (
              <p className="mt-3 text-[10.5px] text-[var(--ink-muted)]">
                另有 {stats.untimedCount} 条历史记录未计时
              </p>
            )}
          </div>
        ) : (
          <>
            {/* 7 日走势 */}
            <section className="g-enter mp-d2 rounded-[18px] border border-[#f4f1ea] bg-[var(--surface)] g-card p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-extrabold text-[var(--ink-strong)]">近 7 日省下</h2>
                <span className="text-[10.5px] text-[var(--ink-muted)] font-mono-num">
                  日均 ¥{Math.round(stats.totalYuan / 7)}
                </span>
              </div>
              <div className="mt-3.5 flex items-end gap-1.5">
                {stats.daily.map((d) => {
                  const pct = d.yuan > 0 ? Math.max(6, Math.round((d.yuan / maxYuan) * 100)) : 2;
                  return (
                    <div key={d.key} className="flex-1 text-center">
                      <b className="block text-[9px] font-medium text-[var(--ink-muted)] font-mono-num mb-1">
                        {d.yuan > 0 ? d.yuan : ''}
                      </b>
                      <div className="h-[86px] flex items-end justify-center">
                        <div
                          className={`w-full max-w-[24px] rounded-t-[6px] transition-all duration-500 ${
                            d.yuan > 0
                              ? d.isToday
                                ? 'bg-[var(--mist-700)]'
                                : 'bg-[var(--mist-300)]'
                              : 'bg-[var(--hairline)]'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span
                        className={`block mt-1.5 text-[9.5px] ${
                          d.isToday
                            ? 'text-[var(--ink-strong)] font-medium'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {d.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 分类占比 */}
            <section className="g-enter mp-d3 rounded-[18px] border border-[#f4f1ea] bg-[var(--surface)] g-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-extrabold text-[var(--ink-strong)]">分类占比</h2>
                <span className="text-[10.5px] text-[var(--ink-muted)]">
                  {stats.categories.length} 类
                </span>
              </div>
              {stats.categories.map((c) => (
                <div key={c.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--ink-primary)]">{c.label}</span>
                    <span className="font-mono-num text-[var(--ink-secondary)]">
                      ¥{c.yuan.toLocaleString('en-US')}
                      <span className="text-[var(--ink-muted)] ml-1.5">{c.pct}%</span>
                    </span>
                  </div>
                  <div className="h-[3px] rounded-full bg-[var(--hairline)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--mist-500)] opacity-70 transition-all duration-500"
                      style={{ width: `${Math.max(2, c.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </section>

            {/* 渠道贡献 */}
            <section className="rounded-[18px] border border-[#f4f1ea] bg-[var(--surface)] g-card overflow-hidden">
              <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
                <h2 className="text-[15px] font-extrabold text-[var(--ink-strong)]">渠道贡献</h2>
                <span className="text-[10.5px] text-[var(--ink-muted)]">
                  {stats.sources.length} 个来源
                </span>
              </div>
              {stats.sources.map((s, idx) => (
                <div
                  key={s.name}
                  className={`flex items-center justify-between gap-3 px-4 py-2.5 ${
                    idx > 0 ? 'border-t border-[#f4f1ea]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] text-[var(--ink-primary)] truncate">{s.name}</p>
                    <p className="text-[10.5px] text-[var(--ink-muted)] mt-0.5">{s.count} 条线索</p>
                  </div>
                  <span className="text-[12.5px] font-medium text-[var(--ink-strong)] font-mono-num shrink-0">
                    ¥{s.yuan.toLocaleString('en-US')}
                  </span>
                </div>
              ))}
            </section>
          </>
        )}

        {/* 数据口径 + 重新估算 */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {stats.streakDays > 0 && (
            <span className="inline-flex items-center gap-1 h-[24px] px-2.5 rounded-full border border-[rgba(169,188,203,0.54)] bg-[var(--mist-50)] text-[10.5px] font-medium text-[var(--mist-ink)]">
              连续 {stats.streakDays} 天
            </span>
          )}
          {stats.estimatedCount > 0 && (
            <span className="inline-flex items-center h-[24px] px-2.5 rounded-full border border-[#e6e2da] text-[10.5px] text-[var(--ink-muted)]">
              {stats.estimatedCount} 条按历史顺序估算
            </span>
          )}
          {stats.untimedCount > 0 && (
            <span className="inline-flex items-center h-[24px] px-2.5 rounded-full border border-[#e6e2da] text-[10.5px] text-[var(--ink-muted)]">
              {stats.untimedCount} 条未计时
            </span>
          )}
        </div>

        {(stats.estimatedCount > 0 || stats.untimedCount > 0) && (
          <button
            type="button"
            onClick={handleReestimate}
            className="w-full min-h-[42px] rounded-full border border-[#e6e2da] text-[12px] text-[var(--ink-secondary)] inline-flex items-center justify-center gap-1.5 cursor-pointer g-press"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.7} />
            重新估算历史
          </button>
        )}
      </div>
    </div>
  );
};



