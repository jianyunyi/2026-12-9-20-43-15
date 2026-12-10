import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Flame,
  Radar,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  HERO_COVER_IMAGE,
  OBTAIN_LABELS,
} from '../../data/freebieRadarData';
import {
  FeedDensity,
  FeedbackDelta,
  FreebieItem,
  KeywordRules,
  RadarCategory,
} from '../../types/radar';
import {
  computeItemFeedbackStats,
  getRemainingCountdown,
} from '../../utils/freshness';
import { getDataOriginLabel } from '../../utils/provenance';
import { matchKeywordRules } from '../../utils/syncBackup';
import { CountUp } from './CountUp';
import { ResilientImage } from './ResilientImage';

interface TodayFeedViewProps {
  items: FreebieItem[];
  allVisibleCount: number;
  selectedCategory: RadarCategory | 'all';
  onSelectCategory: (category: RadarCategory | 'all') => void;
  directFreeOnly: boolean;
  onToggleDirectFree: () => void;
  pinExpiringFirst: boolean;
  onTogglePinExpiring: () => void;
  subscribedOnly: boolean;
  onToggleSubscribedOnly: () => void;
  keywordRules: KeywordRules;
  blockedCount: number;
  onOpenKeywordRules: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  claimedIds: string[];
  feedbackDeltas: Record<string, FeedbackDelta>;
  nowMs: number;
  onOpenDetail: (item: FreebieItem) => void;
  onResetFilters: () => void;
  density: FeedDensity;
  enabledSourceCount: number;
  isRefreshing: boolean;
  onRefreshFeed: () => void;
}

const FILTER_CATEGORIES: Array<{ id: RadarCategory | 'all'; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'ai', label: 'AI 额度' },
  { id: 'game', label: '限免游戏' },
  { id: 'cloud', label: '云服务' },
  { id: 'software', label: '软件授权' },
  { id: 'media', label: '影音会员' },
  { id: 'dev', label: '开发工具' },
  { id: 'vps', label: 'VPS 主机' },
];

const SEARCH_HISTORY_KEY = 'shibei_search_history_v1';

function readSearchHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr)
      ? arr.filter((x): x is string => typeof x === 'string').slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function writeSearchHistory(list: string[]) {
  try {
    window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // 存储失败不影响搜索
  }
}

export const TodayFeedView: React.FC<TodayFeedViewProps> = ({
  items,
  allVisibleCount,
  selectedCategory,
  onSelectCategory,
  directFreeOnly,
  onToggleDirectFree,
  pinExpiringFirst,
  onTogglePinExpiring,
  subscribedOnly,
  onToggleSubscribedOnly,
  keywordRules,
  blockedCount,
  onOpenKeywordRules,
  searchQuery,
  onSearchChange,
  claimedIds,
  feedbackDeltas,
  nowMs,
  onOpenDetail,
  onResetFilters,
  density,
  enabledSourceCount,
  isRefreshing,
  onRefreshFeed,
}) => {
  // 入场动画只播一次：数据刷新时重播会让整页闪一下
  const [entranceDone, setEntranceDone] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setEntranceDone(true), 1100);
    return () => window.clearTimeout(timer);
  }, []);

  const [searchFocused, setSearchFocused] = useState(false);
  const [history, setHistory] = useState<string[]>(() => readSearchHistory());
  const [remoteHot, setRemoteHot] = useState<string[]>([]);

  // 服务端真实搜索热度（没人搜过时返回空，前端回落到内容热度）
  useEffect(() => {
    let cancelled = false;
    fetch('/api/radar/hot-keywords?limit=6')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.keywords)) return;
        const list = data.keywords
          .map((k: unknown) =>
            k && typeof k === 'object' && typeof (k as { query?: unknown }).query === 'string'
              ? (k as { query: string }).query
              : ''
          )
          .filter(Boolean)
          .slice(0, 6);
        setRemoteHot(list);
      })
      .catch(() => {
        // 接口不可用时静默回落
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 热门词：从当前雷达数据里统计出现最多的来源与分类
  const hotKeywords = useMemo(() => {
    if (remoteHot.length > 0) return remoteHot;
    const src = new Map<string, number>();
    const cat = new Map<string, number>();
    items.forEach((it) => {
      if (it.sourceName) src.set(it.sourceName, (src.get(it.sourceName) || 0) + 1);
      if (it.category) cat.set(it.category, (cat.get(it.category) || 0) + 1);
    });
    const topSrc = Array.from(src.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k]) => k);
    const topCat = Array.from(cat.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k]) => CATEGORY_LABELS[k as RadarCategory] ?? k);
    return [...topSrc, ...topCat].slice(0, 6);
  }, [items, remoteHot]);

  const reportKeyword = (kw: string) => {
    try {
      fetch('/api/search/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: kw }),
        keepalive: true,
      }).catch(() => {
        // 静默失败，不影响搜索
      });
    } catch {
      // 忽略
    }
  };

  const rememberKeyword = (raw: string) => {
    const clean = raw.trim().slice(0, 24);
    if (!clean) return;
    const next = [
      clean,
      ...history.filter((h) => h.toLowerCase() !== clean.toLowerCase()),
    ].slice(0, 8);
    writeSearchHistory(next);
    setHistory(next);
    reportKeyword(clean);
  };

  const pickKeyword = (kw: string) => {
    rememberKeyword(kw);
    onSearchChange(kw);
    setSearchFocused(false);
  };

  const removeKeyword = (kw: string) => {
    const next = history.filter((h) => h !== kw);
    writeSearchHistory(next);
    setHistory(next);
  };

  const clearHistory = () => {
    writeSearchHistory([]);
    setHistory([]);
  };

  // Compute freshness, keyword hits & community feedback stats for every item
  const enrichedItems = items.map((item) => {
    const countdown = getRemainingCountdown(item.expiresAt, nowMs);
    const feedback = computeItemFeedbackStats(item, feedbackDeltas[item.id]);
    const { matchedSubscribe } = matchKeywordRules(item, keywordRules);
    return { item, countdown, feedback, matchedSubscribe };
  });

  // Sort: demote likely-expired items; prioritize <24h pinned items; then prioritize subscribed keyword hits
  const sortedItems = [...enrichedItems].sort((a, b) => {
    const aDemoted = a.feedback.isLikelyExpired || Boolean(a.countdown?.isExpired);
    const bDemoted = b.feedback.isLikelyExpired || Boolean(b.countdown?.isExpired);
    if (aDemoted !== bDemoted) return aDemoted ? 1 : -1;

    if (pinExpiringFirst) {
      const aUrgent = Boolean(a.countdown?.isExpiringSoon);
      const bUrgent = Boolean(b.countdown?.isExpiringSoon);
      if (aUrgent !== bUrgent) return aUrgent ? -1 : 1;
      if (aUrgent && bUrgent && a.countdown && b.countdown) {
        return a.countdown.remainingMs - b.countdown.remainingMs;
      }
    }

    const aSub = a.matchedSubscribe.length > 0;
    const bSub = b.matchedSubscribe.length > 0;
    if (aSub !== bSub) return aSub ? -1 : 1;

    return 0;
  });

  // Expiring within 24h spotlight items (active & not demoted)
  const expiringSoonItems = enrichedItems
    .filter(
      (entry) =>
        entry.countdown?.isExpiringSoon &&
        !entry.feedback.isLikelyExpired
    )
    .sort(
      (a, b) =>
        (a.countdown?.remainingMs ?? Infinity) - (b.countdown?.remainingMs ?? Infinity)
    )
    .slice(0, 3);

  const featuredEntry =
    enrichedItems.find((e) => e.item.featured && !e.feedback.isLikelyExpired) ??
    sortedItems[0];
  const featuredItem = featuredEntry?.item;

  const claimedToday = items.filter((i) => claimedIds.includes(i.id));
  const savedYuan = claimedToday.reduce((sum, item) => sum + item.estimatedYuan, 0);
  const totalVisible = Math.max(allVisibleCount, 1);
  const progressRatio = allVisibleCount > 0 ? Math.min(1, claimedToday.length / totalVisible) : 0;

  // 四大赛道：按分类聚合当前在架线索
  const categoryTiles = useMemo(() => {
    const order: Array<typeof items[number]['category']> = [
      'ai', 'game', 'cloud', 'software', 'media', 'dev', 'vps',
    ];
    const map = new Map<string, { count: number; yuan: number }>();
    items.forEach((it) => {
      const cur = map.get(it.category) || { count: 0, yuan: 0 };
      cur.count += 1;
      cur.yuan += it.estimatedYuan || 0;
      map.set(it.category, cur);
    });
    const tones = ['g-tile-orange', 'g-tile-gold', 'g-tile-mint', 'g-tile-violet'];
    return order
      .filter((c) => map.has(c))
      .slice(0, 4)
      .map((c, idx) => {
        const agg = map.get(c) as { count: number; yuan: number };
        return {
          id: c,
          label: CATEGORY_LABELS[c],
          count: agg.count,
          yuan: agg.yuan,
          tone: tones[idx] || 'g-tile-violet',
        };
      });
  }, [items]);

  const remaining = Math.max(0, allVisibleCount - claimedToday.length);

  // 分类色与「四大赛道」保持同一套语义
  const CATEGORY_TONE: Record<string, { bg: string; ink: string }> = {
    ai: { bg: '#ff6b2c', ink: '#ffffff' },
    game: { bg: '#ffca28', ink: '#24211e' },
    cloud: { bg: '#18b87e', ink: '#ffffff' },
    software: { bg: '#7c5cff', ink: '#ffffff' },
    media: { bg: '#0ea5e9', ink: '#ffffff' },
    dev: { bg: '#64748b', ink: '#ffffff' },
    vps: { bg: '#8b5cf6', ink: '#ffffff' },
  };

  return (
    <div className="pb-28 pt-2">
      {/* ============ 1. HUD ============ */}
      <div className="flex items-center justify-between gap-2 px-3.5">
        <span className="g-pill">
          <span className="w-2.5 h-2.5 rounded-full bg-[#ff6b2c]" aria-hidden="true" />
          拾贝雷达
        </span>
        <div className="flex items-center gap-1.5">
          <span className="g-pill" style={{ color: '#d84e14' }}>
            <Flame className="w-3.5 h-3.5" strokeWidth={2.2} />
            <CountUp value={claimedToday.length} className="font-mono-num" />
          </span>
          <span className="g-pill" style={{ color: '#b87e00' }}>
            <Star className="w-3.5 h-3.5" strokeWidth={2.2} />
            <CountUp value={savedYuan} className="font-mono-num" prefix="¥" />
          </span>
        </div>
      </div>

      {/* ============ 2. 英雄卡 ============ */}
      <div
        className={`g-hero mx-3.5 mt-3.5 ${entranceDone ? '' : 'g-enter'}`}
        style={{ ['--i' as string]: 1 }}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <span className="text-[11px] font-extrabold tracking-[0.08em] opacity-90">
              今日雷达 · {allVisibleCount} 条新线索
            </span>
            <h1 className="text-[23px] font-black leading-[1.18]">开扫今日羊毛</h1>
            <span className="text-[12px] opacity-95">
              {expiringSoonItems.length > 0
                ? `${expiringSoonItems.length} 条 24 小时内截止，先抢临期`
                : '全部长期有效，按价值排序慢慢领'}
            </span>
          </div>
          <div
            className="g-bob shrink-0 w-[86px] h-[86px] rounded-[24px] bg-white/22 grid place-items-center -my-1"
            aria-hidden="true"
          >
            <Radar className="w-[52px] h-[52px] text-white" strokeWidth={2.4} />
          </div>
        </div>

        <div className="h-2 rounded-full bg-white/30 overflow-hidden">
          <div
            className="h-full rounded-full bg-[#ffe066] transition-all duration-700 ease-out"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>

        <button type="button" onClick={onRefreshFeed} className="g-btn">
          {isRefreshing ? '同步中…' : `开始今日扫货 · 还剩 ${remaining} 条`}
        </button>
      </div>

      {/* ============ 3. 四大赛道 ============ */}
      <div className="flex items-center justify-between px-3.5 pt-4 pb-2">
        <h2 className="text-[17px] font-black text-[var(--ink-strong)]">四大赛道</h2>
        <span className="text-[11.5px] font-extrabold" style={{ color: '#d84e14' }}>
          已领 {claimedToday.length} / {allVisibleCount}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 px-3.5">
        {categoryTiles.map((tile, idx) => {
          const active = selectedCategory === tile.id;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => onSelectCategory(active ? 'all' : tile.id)}
              style={{ ['--i' as string]: idx + 2 }}
              className={`g-tile ${entranceDone ? '' : 'g-enter'} ${tile.tone} ${active ? 'ring-2 ring-offset-2 ring-[#24211e]' : ''}`}
            >
              <span className="g-tile-tag">{tile.count} 条在架</span>
              <div className="flex flex-col gap-0.5">
                <b className="text-[16px] font-black">{tile.label}</b>
                <span className="text-[11.5px] opacity-90 font-mono-num">
                  ¥{tile.yuan.toLocaleString('en-US')} 可领
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* ============ 4. 临期倒计时 ============ */}
      {expiringSoonItems.length > 0 && !searchQuery.trim() && (
        <div className="g-card mx-3.5 mt-3.5 px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Clock className="w-[15px] h-[15px]" style={{ color: '#d84e14' }} strokeWidth={2.4} />
              <b className="text-[14px] font-extrabold text-[var(--ink-strong)]">倒计时冲刺</b>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className="px-2.5 py-[3px] rounded-full text-[11px] font-extrabold"
                style={{ background: '#fff0e8', color: '#d84e14' }}
              >
                {expiringSoonItems.length} 项
              </span>
              <button
                type="button"
                onClick={onTogglePinExpiring}
                className="px-2.5 py-[3px] rounded-full text-[11px] font-extrabold border-2 border-[#e6e2da] text-[var(--ink-secondary)] cursor-pointer"
              >
                {pinExpiringFirst ? '已置顶' : '置顶'}
              </button>
            </div>
          </div>

          {expiringSoonItems.map(({ item, countdown }) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenDetail(item)}
              className="w-full pt-2.5 mt-2.5 text-left flex items-center justify-between gap-3 border-t-2 border-[#f4f1ea] cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <b className="block text-[13.5px] font-bold leading-[1.4] text-[var(--ink-strong)] line-clamp-1">
                  {item.title}
                </b>
                <span className="block mt-0.5 text-[11px] text-[var(--ink-muted)] font-mono-num">
                  {countdown?.shortLabel} · {item.sourceName}
                </span>
              </div>
              <b className="g-price text-[14px] shrink-0">{item.valueLabel}</b>
            </button>
          ))}
        </div>
      )}

      {/* ============ 5. 搜索 ============ */}
      <div className="mx-3.5 mt-3.5">
        <div className="g-card flex items-center gap-2 h-[46px] px-3.5">
          <Search className="w-[17px] h-[17px] text-[var(--ink-muted)] shrink-0" strokeWidth={2.2} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') rememberKeyword(searchQuery);
            }}
            placeholder="搜索 AI 额度、Epic、Cloudflare…"
            aria-label="搜索今日羊毛与教程"
            className="flex-1 min-w-0 h-full bg-transparent text-[13.5px] font-semibold text-[var(--ink-primary)] placeholder:font-normal placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="清除搜索"
              className="w-6 h-6 flex items-center justify-center text-[var(--ink-muted)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={2.4} />
            </button>
          )}
        </div>

        {searchFocused && !searchQuery.trim() && (hotKeywords.length > 0 || history.length > 0) && (
          <div className="g-card mt-2 p-3.5">
            {hotKeywords.length > 0 && (
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">热门</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {hotKeywords.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pickKeyword(kw)}
                      className="h-[30px] px-3 rounded-full border-2 border-[#e6e2da] bg-white text-[11.5px] font-bold text-[var(--ink-primary)] cursor-pointer"
                    >
                      {kw}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {history.length > 0 && (
              <div className={hotKeywords.length > 0 ? 'mt-3.5 pt-3.5 border-t-2 border-[#f4f1ea]' : ''}>
                <div className="flex items-baseline justify-between">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">最近搜索</p>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={clearHistory}
                    className="text-[10.5px] font-bold text-[var(--ink-muted)] cursor-pointer"
                  >
                    清空
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {history.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 h-[30px] pl-3 pr-1.5 rounded-full bg-[#f2f0eb] text-[11.5px] font-bold text-[var(--ink-secondary)]"
                    >
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => pickKeyword(kw)}
                        className="cursor-pointer"
                      >
                        {kw}
                      </button>
                      <button
                        type="button"
                        aria-label={`删除 ${kw}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => removeKeyword(kw)}
                        className="w-4 h-4 flex items-center justify-center text-[var(--ink-muted)] cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ============ 6. 分类胶囊 ============ */}
      <div className="mt-3.5 px-3.5">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {FILTER_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`shrink-0 h-[32px] px-3 rounded-[14px] text-[12px] font-extrabold border-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#ff6b2c] border-[#ff6b2c] text-white'
                    : 'bg-white border-[#e6e2da] text-[var(--ink-secondary)]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ============ 7. 计数与筛选 ============ */}
      <div className="mx-3.5 mt-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11.5px] font-extrabold text-[var(--ink-muted)] font-mono-num">
            {sortedItems.length} 条
          </span>
          <button
            type="button"
            onClick={onRefreshFeed}
            disabled={isRefreshing}
            aria-label="刷新雷达实时数据"
            className="px-2 h-[26px] rounded-full border-2 border-[#e6e2da] bg-white text-[11px] font-bold text-[var(--ink-muted)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} strokeWidth={2.4} />
            <span>{isRefreshing ? '同步中' : `${enabledSourceCount} 源`}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {keywordRules.subscribe.length > 0 && (
            <button
              type="button"
              onClick={onToggleSubscribedOnly}
              className={`h-[26px] px-2.5 rounded-full text-[11px] font-extrabold border-2 cursor-pointer ${
                subscribedOnly
                  ? 'bg-[#fff0e8] border-[#ff6b2c] text-[#d84e14]'
                  : 'bg-white border-[#e6e2da] text-[var(--ink-muted)]'
              }`}
            >
              订阅
            </button>
          )}
          <button
            type="button"
            onClick={onToggleDirectFree}
            className={`h-[26px] px-2.5 rounded-full text-[11px] font-extrabold border-2 cursor-pointer ${
              directFreeOnly
                ? 'bg-[#fff0e8] border-[#ff6b2c] text-[#d84e14]'
                : 'bg-white border-[#e6e2da] text-[var(--ink-muted)]'
            }`}
          >
            直接免费
          </button>
        </div>
      </div>

      {/* ============ 8. 线索列表 ============ */}
      {sortedItems.length === 0 ? (
        <div className="g-card mx-3.5 mt-3.5 px-5 py-10 text-center">
          <p className="text-[13.5px] font-extrabold text-[var(--ink-strong)]">当前筛选条件下没有线索</p>
          <p className="mt-1.5 text-[11.5px] leading-[1.6] text-[var(--ink-muted)]">
            可能是关键词过严，或关闭了部分数据源
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="g-btn mt-4 h-[40px]"
          >
            恢复默认
          </button>
        </div>
      ) : (
        <div className="g-card mx-3.5 mt-2.5 px-2 py-1">
          {sortedItems.map(({ item, countdown, feedback, matchedSubscribe }, idx) => {
            const isClaimed = claimedIds.includes(item.id);
            const isDemoted = feedback.isLikelyExpired || Boolean(countdown?.isExpired);
            const isUrgent = Boolean(countdown?.isExpiringSoon) && !isDemoted;
            const isFree = item.obtain === 'free';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenDetail(item)}
                style={{ ['--i' as string]: Math.min(idx + 2, 10) }}
                className={`${entranceDone ? '' : 'g-enter'} w-full text-left block px-1.5 py-3 cursor-pointer ${
                  idx > 0 ? 'border-t-2 border-[#f4f1ea]' : ''
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className="shrink-0 w-10 h-10 rounded-[12px] flex items-center justify-center text-[11px] font-black"
                    style={{
                      background: isDemoted ? '#c9c3b8' : CATEGORY_TONE[item.category]?.bg || '#64748b',
                      color: isDemoted ? '#ffffff' : CATEGORY_TONE[item.category]?.ink || '#ffffff',
                      opacity: isDemoted ? 0.7 : 1,
                    }}
                  >
                    {CATEGORY_LABELS[item.category].slice(0, 2)}
                  </span>

                  <div className="flex-1 min-w-0">
                    <b
                      className={`block text-[14px] font-bold leading-[1.42] line-clamp-2 ${
                        isClaimed || isDemoted
                          ? 'text-[var(--ink-muted)] line-through'
                          : 'text-[var(--ink-strong)]'
                      }`}
                    >
                      {item.title}
                    </b>
                    <span className="block mt-1 text-[11px] text-[var(--ink-muted)]">
                      {CATEGORY_LABELS[item.category]} · {item.sourceName} · {item.steps.length} 步
                      {isUrgent && countdown ? ` · ${countdown.shortLabel}` : ''}
                    </span>
                  </div>

                  <div className="shrink-0 text-right">
                    <b className="g-price text-[14px] block">{item.valueLabel}</b>
                    <span
                      className={`block mt-0.5 text-[10px] font-extrabold ${
                        isClaimed ? 'text-[#18b87e]' : isDemoted ? 'text-[var(--ink-muted)]' : 'text-[#d84e14]'
                      }`}
                    >
                      {isClaimed ? '已领取 ✓' : isDemoted ? '待核实' : '去领取'}
                    </span>
                  </div>
                </div>

                {(isFree || matchedSubscribe.length > 0) && !isDemoted && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {isFree && (
                      <span className="g-tag" style={{ background: '#e8fbf3', color: '#0e8a5d' }}>
                        {OBTAIN_LABELS[item.obtain]}
                      </span>
                    )}
                    {matchedSubscribe.length > 0 && (
                      <span className="g-tag">命中「{matchedSubscribe[0]}」</span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};



