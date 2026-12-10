import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MiniProgramShell } from './components/MiniProgram/MiniProgramShell';
import { DesignInspector, LiveSourceStatus } from './components/Workbench/DesignInspector';
import {
  CATEGORY_LABELS,
  FREEBIE_ITEMS,
  INITIAL_PUSH_RULES,
  INITIAL_RADAR_SOURCES,
} from './data/freebieRadarData';
import {
  AccentPreset,
  FeedDensity,
  FeedbackDelta,
  FeedbackVote,
  FreebieItem,
  KeywordRules,
  MiniTab,
  PushRule,
  RadarCategory,
  RadarSource,
  WorkbenchSection,
} from './types/radar';
import { computeItemFeedbackStats } from './utils/freshness';
import { backfillClaimLog, computePeriodStats, type ClaimLog, type StatsRange } from './utils/claimStats';
import {
  DEFAULT_KEYWORD_RULES,
  decodeSyncCode,
  encodeSyncCode,
  matchKeywordRules,
} from './utils/syncBackup';

const WORKBENCH_NAV: Array<{ id: WorkbenchSection; label: string }> = [
  { id: 'prototype', label: '界面原型' },
  { id: 'flows', label: '页面流程' },
  { id: 'tokens', label: '设计规范' },
  { id: 'channels', label: '发布与源码' },
];

const STORAGE_KEYS = {
  claimed: 'shibei_claimed_ids_v1',
  claimLog: 'shibei_claim_log_v1',
  claimEstimate: 'shibei_claim_estimate_v1',
  bookmarked: 'shibei_bookmarked_ids_v1',
  steps: 'shibei_steps_map_v1',
  sources: 'shibei_sources_v1',
  pushRules: 'shibei_push_rules_v1',
  votes: 'shibei_feedback_votes_v1',
  deltas: 'shibei_feedback_deltas_v1',
  pinExpiring: 'shibei_pin_expiring_v1',
  keywordRules: 'shibei_keyword_rules_v1',
};

function readLocalState<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface EstimateMeta {
  count: number;
  ids: string[];
}

/** 读取「历史估算」元信息；兼容早期只存数字的格式 */
function readEstimateMeta(): EstimateMeta {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.claimEstimate);
    if (!raw) return { count: 0, ids: [] };
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'number') return { count: parsed, ids: [] };
    if (parsed && typeof parsed === 'object') {
      return {
        count: typeof parsed.count === 'number' ? parsed.count : 0,
        ids: Array.isArray(parsed.ids)
          ? parsed.ids.filter((x: unknown): x is string => typeof x === 'string')
          : [],
      };
    }
    return { count: 0, ids: [] };
  } catch {
    return { count: 0, ids: [] };
  }
}

function writeEstimateMeta(meta: EstimateMeta) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.claimEstimate, JSON.stringify(meta));
  } catch {
    // 忽略存储失败
  }
}

export default function App() {
  // Desktop Workbench State
  const [workbenchSection, setWorkbenchSection] = useState<WorkbenchSection>('prototype');
  const [focusPreview, setFocusPreview] = useState(false);

  // Visual Design Tokens State
  const [isDark, setIsDark] = useState(false);
  const [accent, setAccent] = useState<AccentPreset>('wechat');
  const [density, setDensity] = useState<FeedDensity>('standard');

  // Live Radar Feed State
  const [radarItems, setRadarItems] = useState<FreebieItem[]>(FREEBIE_ITEMS);
  const [customRssItems, setCustomRssItems] = useState<FreebieItem[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [liveSources, setLiveSources] = useState<LiveSourceStatus[]>([]);

  // WeChat Mini Program Interactive State
  const [activeTab, setActiveTab] = useState<MiniTab>('today');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<RadarCategory | 'all'>('all');
  const [directFreeOnly, setDirectFreeOnly] = useState(false);
  const [pinExpiringFirst, setPinExpiringFirst] = useState<boolean>(() =>
    readLocalState<boolean>(STORAGE_KEYS.pinExpiring, true)
  );
  const [subscribedOnly, setSubscribedOnly] = useState(false);
  const [sourcesSubTab, setSourcesSubTab] = useState<'channels' | 'keywords'>('channels');
  const [keywordRules, setKeywordRules] = useState<KeywordRules>(() =>
    readLocalState<KeywordRules>(STORAGE_KEYS.keywordRules, DEFAULT_KEYWORD_RULES)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [userVotes, setUserVotes] = useState<Record<string, FeedbackVote>>(() =>
    readLocalState<Record<string, FeedbackVote>>(STORAGE_KEYS.votes, {})
  );
  const [feedbackDeltas, setFeedbackDeltas] = useState<Record<string, FeedbackDelta>>(() =>
    readLocalState<Record<string, FeedbackDelta>>(STORAGE_KEYS.deltas, {})
  );

  const [sources, setSources] = useState<RadarSource[]>(() =>
    readLocalState<RadarSource[]>(STORAGE_KEYS.sources, INITIAL_RADAR_SOURCES)
  );
  const [pushRules, setPushRules] = useState<PushRule[]>(() =>
    readLocalState<PushRule[]>(STORAGE_KEYS.pushRules, INITIAL_PUSH_RULES)
  );
  const [claimedIds, setClaimedIds] = useState<string[]>(() =>
    readLocalState<string[]>(STORAGE_KEYS.claimed, ['epic-weekly-double'])
  );
  // 领取时间戳：支撑周/月复盘。首次升级时把历史已领条目补记为迁移时刻。
  const [claimLog, setClaimLog] = useState<ClaimLog>(() => {
    const stored = readLocalState<ClaimLog>(STORAGE_KEYS.claimLog, {});
    const legacy = readLocalState<string[]>(STORAGE_KEYS.claimed, ['epic-weekly-double']);
    const { claimLog: merged, added, addedIds } = backfillClaimLog(legacy, stored, Date.now());
    if (added > 0) {
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.claimEstimate,
          JSON.stringify({ count: added, ids: addedIds })
        );
      } catch {
        // 忽略存储失败，不影响主流程
      }
    }
    return merged;
  });
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() =>
    readLocalState<string[]>(STORAGE_KEYS.bookmarked, [
      'ai-api-daily-credit',
      'cloudflare-workers-r2',
    ])
  );
  const [completedSteps, setCompletedSteps] = useState<Record<string, string[]>>(() =>
    readLocalState<Record<string, string[]>>(STORAGE_KEYS.steps, {
      'ai-api-daily-credit': ['s1', 's2'],
      'epic-weekly-double': ['g1', 'g2', 'g3'],
    })
  );

  // Live 1-second tick for <24h expiry countdown clocks
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  // Fetch live freebie-radar aggregated feed from Express backend
  const fetchLiveFeed = useCallback(
    async (forceRefresh = false, notify = false) => {
      setIsRefreshing(true);
      try {
        const res = await fetch(`/api/radar/feed${forceRefresh ? '?refresh=1' : ''}`);
        if (!res.ok) throw new Error('HTTP error');
        const data = (await res.json()) as {
          items?: FreebieItem[];
          fetchedAt?: string;
          liveSources?: LiveSourceStatus[];
          feedbackDeltas?: Record<string, FeedbackDelta>;
        };
        if (Array.isArray(data.items) && data.items.length > 0) {
          setRadarItems(data.items);
        }
        if (data.fetchedAt) {
          setLastSyncedAt(data.fetchedAt);
        }
        if (Array.isArray(data.liveSources)) {
          setLiveSources(data.liveSources);
        }
        if (data.feedbackDeltas && typeof data.feedbackDeltas === 'object') {
          setFeedbackDeltas((prev) => ({ ...prev, ...data.feedbackDeltas }));
        }
        if (notify) {
          const liveCount = (data.liveSources ?? []).reduce((sum, s) => sum + s.count, 0);
          showToast(
            liveCount > 0 ? `已同步 ${liveCount} 条实时渠道线索` : '已刷新本地精选库'
          );
        }
      } catch {
        if (notify) {
          showToast('实时拉取暂不可用，已展示本地精选库');
        }
      } finally {
        setIsRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    fetchLiveFeed(false, false);
  }, [fetchLiveFeed]);

  // Persist non-sensitive UI checklists in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.claimed, JSON.stringify(claimedIds));
      window.localStorage.setItem(STORAGE_KEYS.claimLog, JSON.stringify(claimLog));
      window.localStorage.setItem(STORAGE_KEYS.bookmarked, JSON.stringify(bookmarkedIds));
      window.localStorage.setItem(STORAGE_KEYS.steps, JSON.stringify(completedSteps));
      window.localStorage.setItem(STORAGE_KEYS.sources, JSON.stringify(sources));
      window.localStorage.setItem(STORAGE_KEYS.pushRules, JSON.stringify(pushRules));
      window.localStorage.setItem(STORAGE_KEYS.votes, JSON.stringify(userVotes));
      window.localStorage.setItem(STORAGE_KEYS.deltas, JSON.stringify(feedbackDeltas));
      window.localStorage.setItem(STORAGE_KEYS.pinExpiring, JSON.stringify(pinExpiringFirst));
      window.localStorage.setItem(STORAGE_KEYS.keywordRules, JSON.stringify(keywordRules));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [
    claimedIds,
    claimLog,
    bookmarkedIds,
    completedSteps,
    sources,
    pushRules,
    userVotes,
    feedbackDeltas,
    pinExpiringFirst,
    keywordRules,
  ]);

  // Sync Tailwind v4 dark class & accent preset on documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  useEffect(() => {
    const root = document.documentElement;
    if (accent === 'wechat') {
      root.removeAttribute('data-accent');
    } else {
      root.setAttribute('data-accent', accent);
    }
  }, [accent]);

  const handleCopyText = (value: string, message: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).catch(() => {
        // Silent fallback inside restricted iframes
      });
    }
    showToast(message);
  };

  const allCombinedItems = useMemo(
    () => [...customRssItems, ...radarItems],
    [customRssItems, radarItems]
  );

  const enabledSourceIds = useMemo(
    () => new Set(sources.filter((s) => s.enabled).map((s) => s.id)),
    [sources]
  );

  const enabledSourceItems = useMemo(
    () => allCombinedItems.filter((item) => enabledSourceIds.has(item.sourceId)),
    [allCombinedItems, enabledSourceIds]
  );

  const { nonBlockedItems, blockedCount, subscribedHitCount } = useMemo(() => {
    let blocked = 0;
    let subscribedHits = 0;
    const kept: FreebieItem[] = [];

    for (const item of enabledSourceItems) {
      const { matchedBlock, matchedSubscribe } = matchKeywordRules(item, keywordRules);
      if (matchedBlock.length > 0) {
        blocked += 1;
        continue;
      }
      if (matchedSubscribe.length > 0) {
        subscribedHits += 1;
      }
      kept.push(item);
    }

    return {
      nonBlockedItems: kept,
      blockedCount: blocked,
      subscribedHitCount: subscribedHits,
    };
  }, [enabledSourceItems, keywordRules]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nonBlockedItems.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (directFreeOnly && item.obtain !== 'free') {
        return false;
      }
      if (subscribedOnly && keywordRules.subscribe.length > 0) {
        const { matchedSubscribe } = matchKeywordRules(item, keywordRules);
        if (matchedSubscribe.length === 0) return false;
      }
      if (q) {
        const catLabel = CATEGORY_LABELS[item.category] ?? item.category;
        const hay = `${item.title} ${item.summary} ${item.sourceName} ${item.category} ${catLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    nonBlockedItems,
    selectedCategory,
    directFreeOnly,
    subscribedOnly,
    keywordRules,
    searchQuery,
  ]);

  const selectedItem = useMemo(
    () => allCombinedItems.find((i) => i.id === selectedItemId) ?? null,
    [allCombinedItems, selectedItemId]
  );

  const [statsRange, setStatsRange] = useState<StatsRange>('week');
  const periodStats = useMemo(
    () =>
      computePeriodStats(
        allCombinedItems,
        claimLog,
        statsRange,
        nowMs,
        readEstimateMeta().count
      ),
    [allCombinedItems, claimLog, statsRange, nowMs]
  );

  const handleToggleClaim = (id: string) => {
    setClaimedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
      setClaimLog((log) => {
        const nextLog = { ...log };
        if (exists) {
          delete nextLog[id];
        } else {
          nextLog[id] = new Date().toISOString();
        }
        return nextLog;
      });
      showToast(exists ? '已取消领取标记' : '已计入今日羊毛账本');
      return next;
    });
  };

  /** 重新估算历史：只重排「估算出来」的条目，真实记录的时间戳保持不变 */
  const handleReestimateClaims = () => {
    const meta = readEstimateMeta();
    const base: ClaimLog = { ...claimLog };
    for (const id of meta.ids) delete base[id];

    const { claimLog: next, added, addedIds } = backfillClaimLog(claimedIds, base, Date.now());
    setClaimLog(next);
    writeEstimateMeta({ count: added, ids: addedIds });
    showToast(added > 0 ? `已按领取顺序重新估算 ${added} 条` : '没有需要重新估算的历史');
  };

  const handleToggleBookmark = (id: string) => {
    setBookmarkedIds((prev) => {
      const exists = prev.includes(id);
      showToast(exists ? '已移出教程收藏' : '已收藏该实操教程');
      return exists ? prev.filter((item) => item !== id) : [...prev, id];
    });
  };

  const handleToggleStep = (itemId: string, stepId: string) => {
    setCompletedSteps((prev) => {
      const current = prev[itemId] ?? [];
      const next = current.includes(stepId)
        ? current.filter((s) => s !== stepId)
        : [...current, stepId];
      return { ...prev, [itemId]: next };
    });
  };

  const handleSetAllSteps = (itemId: string, stepIds: string[]) => {
    setCompletedSteps((prev) => ({ ...prev, [itemId]: stepIds }));
    showToast(stepIds.length > 0 ? '已全选所有实操步骤' : '已清空当前步骤勾选');
  };

  const handleTogglePinExpiring = () => {
    setPinExpiringFirst((prev) => {
      const next = !prev;
      showToast(next ? '已将 24 小时内临期羊毛置顶' : '已切换为默认综合排序');
      return next;
    });
  };

  const handleVoteFeedback = async (itemId: string, vote: FeedbackVote) => {
    const previousVote = userVotes[itemId] ?? null;
    const nextVote: FeedbackVote | null = previousVote === vote ? null : vote;

    // Optimistic local state update
    setUserVotes((prev) => {
      const updated = { ...prev };
      if (nextVote) {
        updated[itemId] = nextVote;
      } else {
        delete updated[itemId];
      }
      return updated;
    });

    const currentDelta = feedbackDeltas[itemId] ?? { validDelta: 0, expiredDelta: 0 };
    const optimisticDelta: FeedbackDelta = {
      validDelta: Math.max(
        0,
        currentDelta.validDelta -
          (previousVote === 'valid' ? 1 : 0) +
          (nextVote === 'valid' ? 1 : 0)
      ),
      expiredDelta: Math.max(
        0,
        currentDelta.expiredDelta -
          (previousVote === 'expired' ? 1 : 0) +
          (nextVote === 'expired' ? 1 : 0)
      ),
    };

    setFeedbackDeltas((prev) => ({ ...prev, [itemId]: optimisticDelta }));

    const targetItem = allCombinedItems.find((i) => i.id === itemId);
    if (!nextVote) {
      showToast('已撤回实效性反馈');
    } else if (nextVote === 'valid') {
      showToast('感谢反馈，已计入实测有效');
    } else if (targetItem && computeItemFeedbackStats(targetItem, optimisticDelta).isLikelyExpired) {
      showToast('已记录失效反馈，该线索已在首页自动降权灰显');
    } else {
      showToast('已记录失效反馈，感谢协助排雷');
    }

    try {
      const res = await fetch('/api/radar/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId, vote: nextVote, previousVote }),
      });
      if (res.ok) {
        const data = (await res.json()) as { delta?: FeedbackDelta };
        if (data.delta) {
          setFeedbackDeltas((prev) => ({ ...prev, [itemId]: data.delta! }));
        }
      }
    } catch {
      // Keep optimistic state if offline
    }
  };

  const handleToggleSource = (sourceId: string) => {
    setSources((prev) =>
      prev.map((s) => {
        if (s.id !== sourceId) return s;
        const nextEnabled = !s.enabled;
        showToast(`${nextEnabled ? '已启用' : '已暂停'}「${s.name}」`);
        return { ...s, enabled: nextEnabled };
      })
    );
  };

  const handleAddCustomSource = (newSource: RadarSource, fetchedItems?: FreebieItem[]) => {
    setSources((prev) => [newSource, ...prev]);
    if (fetchedItems && fetchedItems.length > 0) {
      setCustomRssItems((prev) => [...fetchedItems, ...prev]);
      showToast(`已新增「${newSource.name}」并同步 ${fetchedItems.length} 条`);
    } else {
      showToast(`已新增渠道「${newSource.name}」`);
    }
  };

  const handleTogglePushRule = (ruleId: string) => {
    setPushRules((prev) =>
      prev.map((rule) => {
        if (rule.id !== ruleId) return rule;
        const next = !rule.enabled;
        showToast(`${next ? '已开启' : '已关闭'}「${rule.title}」`);
        return { ...rule, enabled: next };
      })
    );
  };

  const handleAddKeyword = (kind: 'subscribe' | 'block', rawKeyword: string) => {
    const clean = rawKeyword.trim().slice(0, 24);
    if (!clean) return;

    setKeywordRules((prev) => {
      const targetList = prev[kind];
      if (targetList.some((k) => k.toLowerCase() === clean.toLowerCase())) {
        showToast(`「${clean}」已在${kind === 'subscribe' ? '订阅' : '屏蔽'}列表中`);
        return prev;
      }
      if (targetList.length >= 20) {
        showToast(`${kind === 'subscribe' ? '订阅' : '屏蔽'}词最多支持 20 个`);
        return prev;
      }
      showToast(
        kind === 'subscribe'
          ? `已订阅关键词「${clean}」`
          : `已添加屏蔽词「${clean}」，首页即时降噪`
      );
      return {
        ...prev,
        [kind]: [...targetList, clean],
      };
    });
  };

  const handleRemoveKeyword = (kind: 'subscribe' | 'block', keyword: string) => {
    setKeywordRules((prev) => {
      const nextList = prev[kind].filter((k) => k !== keyword);
      if (kind === 'subscribe' && nextList.length === 0) {
        setSubscribedOnly(false);
      }
      return { ...prev, [kind]: nextList };
    });
    showToast(`已移除${kind === 'subscribe' ? '订阅' : '屏蔽'}词「${keyword}」`);
  };

  const handleOpenKeywordRules = () => {
    setSelectedItemId(null);
    setSourcesSubTab('keywords');
    setActiveTab('sources');
  };

  const handleGenerateSyncCode = (): string => {
    return encodeSyncCode({
      v: 1,
      exportedAt: new Date().toISOString(),
      claimedIds,
      bookmarkedIds,
      completedSteps,
      keywordRules,
      disabledSourceIds: sources.filter((s) => !s.enabled).map((s) => s.id),
      enabledPushRuleIds: pushRules.filter((r) => r.enabled).map((r) => r.id),
    });
  };

  const handleImportSyncCode = (rawCode: string): { ok: boolean; error?: string } => {
    try {
      const payload = decodeSyncCode(rawCode);
      setClaimedIds(payload.claimedIds);
      setBookmarkedIds(payload.bookmarkedIds);
      setCompletedSteps(payload.completedSteps);
      setKeywordRules(payload.keywordRules);

      const disabledSet = new Set(payload.disabledSourceIds);
      setSources((prev) =>
        prev.map((source) => ({
          ...source,
          enabled: !disabledSet.has(source.id),
        }))
      );

      const enabledPushSet = new Set(payload.enabledPushRuleIds);
      setPushRules((prev) =>
        prev.map((rule) => ({
          ...rule,
          enabled: enabledPushSet.has(rule.id),
        }))
      );

      showToast('跨设备配置与羊毛账本已成功恢复');
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : '同步口令解析失败';
      return { ok: false, error: message };
    }
  };

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setDirectFreeOnly(false);
    setSubscribedOnly(false);
    setSearchQuery('');
    setSources(INITIAL_RADAR_SOURCES);
    showToast('已恢复全部渠道与默认筛选');
  };

  const handleResetProgress = () => {
    setClaimedIds([]);
    setBookmarkedIds([]);
    setCompletedSteps({});
    showToast('已清空个人领取与步骤进度');
  };

  const handleJumpToScreen = (target: MiniTab | 'detail') => {
    if (target === 'detail') {
      setSelectedItemId(allCombinedItems[0]?.id ?? null);
    } else {
      setSelectedItemId(null);
      setActiveTab(target);
    }
  };

  const handleSimulateEmptyState = () => {
    setSelectedItemId(null);
    setActiveTab('today');
    setSearchQuery('暂无匹配演示词');
    showToast('已切换至空状态兜底视图');
  };

  const handleResetAll = () => {
    setIsDark(false);
    setAccent('wechat');
    setDensity('standard');
    setSelectedCategory('all');
    setDirectFreeOnly(false);
    setSubscribedOnly(false);
    setPinExpiringFirst(true);
    setSourcesSubTab('channels');
    setKeywordRules(DEFAULT_KEYWORD_RULES);
    setSearchQuery('');
    setSelectedItemId(null);
    setActiveTab('today');
    setCustomRssItems([]);
    setUserVotes({});
    setFeedbackDeltas({});
    setSources(INITIAL_RADAR_SOURCES);
    setPushRules(INITIAL_PUSH_RULES);
    setClaimedIds(['epic-weekly-double']);
    setBookmarkedIds(['ai-api-daily-credit', 'cloudflare-workers-r2']);
    setCompletedSteps({
      'ai-api-daily-credit': ['s1', 's2'],
      'epic-weekly-double': ['g1', 'g2', 'g3'],
    });
    showToast('已恢复默认演示状态');
  };

  return (
    <div className="min-h-[100dvh] bg-[#F3F4F6] dark:bg-[#0C0F14] text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Desktop-Only 3-Zone Top Bar */}
      <header className="hidden lg:block sticky top-0 z-40 bg-white/90 dark:bg-[#11151C]/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div className="max-w-[1320px] mx-auto h-[64px] px-8 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setFocusPreview(false);
              setWorkbenchSection('prototype');
            }}
            className="text-[18px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            拾贝雷达
          </button>

          <nav
            aria-label="设计审阅导航"
            className="flex items-center gap-7 text-[14px] font-medium"
          >
            {WORKBENCH_NAV.map((nav) => {
              const active = !focusPreview && workbenchSection === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setFocusPreview(false);
                    setWorkbenchSection(nav.id);
                  }}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'accent-border text-zinc-900 dark:text-zinc-100'
                      : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setFocusPreview((prev) => !prev)}
              className="px-4 py-2 rounded-xl accent-bg text-white text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {focusPreview ? '返回工作台' : '纯净预览'}
            </button>
          </div>
        </div>
      </header>

      {/* Responsive Workspace Layout */}
      <div
        className={`w-full ${
          focusPreview
            ? 'lg:py-10 lg:flex lg:justify-center lg:items-start'
            : 'lg:max-w-[1320px] lg:mx-auto lg:px-8 lg:py-8 lg:grid lg:grid-cols-[412px_minmax(0,1fr)] lg:gap-12 lg:items-start'
        }`}
      >
        <div className={focusPreview ? '' : 'lg:sticky lg:top-[92px] flex justify-center'}>
          <MiniProgramShell
            activeTab={activeTab}
            onChangeTab={(tab) => {
              setSelectedItemId(null);
              setActiveTab(tab);
            }}
            selectedItem={selectedItem}
            onSelectItem={(item) => setSelectedItemId(item ? item.id : null)}
            allItems={allCombinedItems}
            filteredItems={filteredItems}
            allEnabledSourceItemsCount={nonBlockedItems.length}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            directFreeOnly={directFreeOnly}
            onToggleDirectFree={() => setDirectFreeOnly((prev) => !prev)}
            pinExpiringFirst={pinExpiringFirst}
            onTogglePinExpiring={handleTogglePinExpiring}
            subscribedOnly={subscribedOnly}
            onToggleSubscribedOnly={() => setSubscribedOnly((prev) => !prev)}
            keywordRules={keywordRules}
            blockedCount={blockedCount}
            subscribedHitCount={subscribedHitCount}
            sourcesSubTab={sourcesSubTab}
            onChangeSourcesSubTab={setSourcesSubTab}
            onOpenKeywordRules={handleOpenKeywordRules}
            onAddKeyword={handleAddKeyword}
            onRemoveKeyword={handleRemoveKeyword}
            onGenerateSyncCode={handleGenerateSyncCode}
            onImportSyncCode={handleImportSyncCode}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            periodStats={periodStats}
            statsRange={statsRange}
            onChangeStatsRange={setStatsRange}
            onShareStats={() =>
              showToast(`本周期省下 ¥${periodStats.totalYuan}，共 ${periodStats.count} 项`)
            }
            onReestimateClaims={handleReestimateClaims}
            claimedIds={claimedIds}
            onToggleClaim={handleToggleClaim}
            bookmarkedIds={bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            completedSteps={completedSteps}
            onToggleStep={handleToggleStep}
            onSetAllSteps={handleSetAllSteps}
            userVotes={userVotes}
            feedbackDeltas={feedbackDeltas}
            nowMs={nowMs}
            onVoteFeedback={handleVoteFeedback}
            sources={sources}
            onToggleSource={handleToggleSource}
            onAddCustomSource={handleAddCustomSource}
            pushRules={pushRules}
            onTogglePushRule={handleTogglePushRule}
            onResetFilters={handleResetFilters}
            onResetProgress={handleResetProgress}
            density={density}
            isDark={isDark}
            onToggleDark={() => setIsDark((prev) => !prev)}
            toastMessage={toastMessage}
            onShowToast={showToast}
            onCopyText={handleCopyText}
            isRefreshing={isRefreshing}
            onRefreshFeed={() => fetchLiveFeed(true, true)}
          />
        </div>

        {!focusPreview && (
          <aside className="hidden lg:block min-w-0">
            <DesignInspector
              section={workbenchSection}
              activeTab={activeTab}
              selectedItem={selectedItem}
              onJumpToScreen={handleJumpToScreen}
              isDark={isDark}
              onSetDark={setIsDark}
              accent={accent}
              onSetAccent={setAccent}
              density={density}
              onSetDensity={setDensity}
              directFreeOnly={directFreeOnly}
              onToggleDirectFree={() => setDirectFreeOnly((prev) => !prev)}
              onSimulateEmptyState={handleSimulateEmptyState}
              onResetAll={handleResetAll}
              sources={sources}
              onCopyText={handleCopyText}
              isRefreshing={isRefreshing}
              onRefreshFeed={() => fetchLiveFeed(true, true)}
              lastSyncedAt={lastSyncedAt}
              liveSources={liveSources}
            />
          </aside>
        )}
      </div>
    </div>
  );
}







