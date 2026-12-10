import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Compass,
  Moon,
  Radio,
  Share2,
  Sun,
  User,
  Copy,
  Home,
} from 'lucide-react';
import {
  FeedDensity,
  FeedbackDelta,
  FeedbackVote,
  FreebieItem,
  KeywordRules,
  MiniTab,
  PushRule,
  RadarCategory,
  RadarSource,
} from '../../types/radar';
import { DealDetailView } from './DealDetailView';
import { GuidesLibraryView } from './GuidesLibraryView';
import { MineProfileView } from './MineProfileView';
import { SourcesChannelView } from './SourcesChannelView';
import type { PeriodStats, StatsRange } from '../../utils/claimStats';
import { StatsView } from './StatsView';
import { TodayFeedView } from './TodayFeedView';
import { WeChatHeader } from './WeChatHeader';

interface MiniProgramShellProps {
  activeTab: MiniTab;
  onChangeTab: (tab: MiniTab) => void;
  selectedItem: FreebieItem | null;
  onSelectItem: (item: FreebieItem | null) => void;
  allItems: FreebieItem[];
  filteredItems: FreebieItem[];
  allEnabledSourceItemsCount: number;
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
  subscribedHitCount: number;
  sourcesSubTab: 'channels' | 'keywords';
  onChangeSourcesSubTab: (tab: 'channels' | 'keywords') => void;
  onOpenKeywordRules: () => void;
  onAddKeyword: (kind: 'subscribe' | 'block', keyword: string) => void;
  onRemoveKeyword: (kind: 'subscribe' | 'block', keyword: string) => void;
  onGenerateSyncCode: () => string;
  onImportSyncCode: (rawCode: string) => { ok: boolean; error?: string };
  searchQuery: string;
  onSearchChange: (q: string) => void;
  periodStats: PeriodStats;
  statsRange: StatsRange;
  onChangeStatsRange: (range: StatsRange) => void;
  onShareStats: () => void;
  onReestimateClaims: () => void;
  claimedIds: string[];
  onToggleClaim: (id: string) => void;
  bookmarkedIds: string[];
  onToggleBookmark: (id: string) => void;
  completedSteps: Record<string, string[]>;
  onToggleStep: (itemId: string, stepId: string) => void;
  onSetAllSteps: (itemId: string, stepIds: string[]) => void;
  userVotes: Record<string, FeedbackVote>;
  feedbackDeltas: Record<string, FeedbackDelta>;
  nowMs: number;
  onVoteFeedback: (itemId: string, vote: FeedbackVote) => void;
  sources: RadarSource[];
  onToggleSource: (sourceId: string) => void;
  onAddCustomSource: (source: RadarSource, fetchedItems?: FreebieItem[]) => void;
  pushRules: PushRule[];
  onTogglePushRule: (ruleId: string) => void;
  onResetFilters: () => void;
  onResetProgress: () => void;
  density: FeedDensity;
  isDark: boolean;
  onToggleDark: () => void;
  toastMessage: string | null;
  onShowToast: (msg: string) => void;
  onCopyText: (value: string, message: string) => void;
  isRefreshing: boolean;
  onRefreshFeed: () => void;
}

const TAB_TITLES: Record<MiniTab, string> = {
  today: '拾贝雷达',
  guides: '实操教程',
  sources: 'freebie-radar 渠道',
  stats: '周期复盘',
  mine: '我的清单',
};

const NAV_TABS: Array<{ id: MiniTab; label: string; icon: React.FC<{ className?: string; strokeWidth?: number }> }> = [
  { id: 'today', label: '今日', icon: Compass },
  { id: 'guides', label: '教程', icon: BookOpen },
  { id: 'sources', label: '渠道', icon: Radio },
  { id: 'stats', label: '复盘', icon: BarChart3 },
  { id: 'mine', label: '我的', icon: User },
];

export const MiniProgramShell: React.FC<MiniProgramShellProps> = ({
  activeTab,
  onChangeTab,
  selectedItem,
  onSelectItem,
  allItems,
  filteredItems,
  allEnabledSourceItemsCount,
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
  subscribedHitCount,
  sourcesSubTab,
  onChangeSourcesSubTab,
  onOpenKeywordRules,
  onAddKeyword,
  onRemoveKeyword,
  onGenerateSyncCode,
  onImportSyncCode,
  searchQuery,
  onSearchChange,
  periodStats,
  statsRange,
  onChangeStatsRange,
  onShareStats,
  onReestimateClaims,
  claimedIds,
  onToggleClaim,
  bookmarkedIds,
  onToggleBookmark,
  completedSteps,
  onToggleStep,
  onSetAllSteps,
  userVotes,
  feedbackDeltas,
  nowMs,
  onVoteFeedback,
  sources,
  onToggleSource,
  onAddCustomSource,
  pushRules,
  onTogglePushRule,
  onResetFilters,
  onResetProgress,
  density,
  isDark,
  onToggleDark,
  toastMessage,
  onShowToast,
  onCopyText,
  isRefreshing,
  onRefreshFeed,
}) => {
  const [capsuleMenuOpen, setCapsuleMenuOpen] = useState(false);

  const headerTitle = selectedItem ? '实操详情' : TAB_TITLES[activeTab];
  const enabledSourceCount = sources.filter((s) => s.enabled).length;

  return (
    <div className="mp-root relative w-full min-h-[100dvh] lg:min-h-0 lg:w-[392px] lg:h-[812px] lg:rounded-[44px] lg:border-[8px] lg:border-zinc-900 dark:lg:border-zinc-800 lg:ring-1 lg:ring-black/10 dark:lg:ring-white/10 bg-[#faf9f6] dark:bg-[#14151A] lg:shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] dark:lg:shadow-[0_28px_70px_-15px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col">
      {/* Authentic WeChat Mini Program Top Bar */}
      <WeChatHeader
        title={headerTitle}
        showBack={Boolean(selectedItem)}
        onBack={() => onSelectItem(null)}
        onOpenCapsuleMenu={() => setCapsuleMenuOpen(true)}
        onCapsuleExit={() => {
          onSelectItem(null);
          onChangeTab('today');
          onShowToast('已回到「拾贝雷达」首页');
        }}
      />

      {/* Scrollable Main Content Viewport */}
      <main className="flex-1 overflow-y-auto mp-scroll bg-[#faf9f6] dark:bg-[#14151A]">
        <div key={selectedItem ? `detail-${selectedItem.id}` : `tab-${activeTab}`} className="animate-mp-enter">
        {selectedItem ? (
          <DealDetailView
            item={selectedItem}
            completedStepIds={completedSteps[selectedItem.id] ?? []}
            isClaimed={claimedIds.includes(selectedItem.id)}
            isBookmarked={bookmarkedIds.includes(selectedItem.id)}
            userVote={userVotes[selectedItem.id] ?? null}
            feedbackDelta={feedbackDeltas[selectedItem.id]}
            nowMs={nowMs}
            onToggleStep={(stepId) => onToggleStep(selectedItem.id, stepId)}
            onSetAllSteps={(stepIds) => onSetAllSteps(selectedItem.id, stepIds)}
            onToggleClaim={() => onToggleClaim(selectedItem.id)}
            onToggleBookmark={() => onToggleBookmark(selectedItem.id)}
            onVoteFeedback={(vote) => onVoteFeedback(selectedItem.id, vote)}
            onCopyText={onCopyText}
          />
        ) : (
          <>
            {activeTab === 'today' && (
              <TodayFeedView
                items={filteredItems}
                allVisibleCount={allEnabledSourceItemsCount}
                selectedCategory={selectedCategory}
                onSelectCategory={onSelectCategory}
                directFreeOnly={directFreeOnly}
                onToggleDirectFree={onToggleDirectFree}
                pinExpiringFirst={pinExpiringFirst}
                onTogglePinExpiring={onTogglePinExpiring}
                subscribedOnly={subscribedOnly}
                onToggleSubscribedOnly={onToggleSubscribedOnly}
                keywordRules={keywordRules}
                blockedCount={blockedCount}
                onOpenKeywordRules={onOpenKeywordRules}
                searchQuery={searchQuery}
                onSearchChange={onSearchChange}
                claimedIds={claimedIds}
                feedbackDeltas={feedbackDeltas}
                nowMs={nowMs}
                onOpenDetail={(item) => onSelectItem(item)}
                onResetFilters={onResetFilters}
                density={density}
                enabledSourceCount={enabledSourceCount}
                isRefreshing={isRefreshing}
                onRefreshFeed={onRefreshFeed}
              />
            )}

            {activeTab === 'guides' && (
              <GuidesLibraryView
                items={allItems}
                completedSteps={completedSteps}
                bookmarkedIds={bookmarkedIds}
                onToggleBookmark={onToggleBookmark}
                onOpenDetail={(item) => onSelectItem(item)}
              />
            )}

            {activeTab === 'sources' && (
              <SourcesChannelView
                sources={sources}
                keywordRules={keywordRules}
                subTab={sourcesSubTab}
                onChangeSubTab={onChangeSourcesSubTab}
                subscribedHitCount={subscribedHitCount}
                blockedHitCount={blockedCount}
                onToggleSource={onToggleSource}
                onAddCustomSource={onAddCustomSource}
                onAddKeyword={onAddKeyword}
                onRemoveKeyword={onRemoveKeyword}
                onCopyText={onCopyText}
              />
            )}

            {activeTab === 'stats' && (
              <StatsView
                stats={periodStats}
                range={statsRange}
                onChangeRange={onChangeStatsRange}
                onShare={onShareStats}
                onReestimate={onReestimateClaims}
              />
            )}

            {activeTab === 'mine' && (
              <MineProfileView
                allItems={allItems}
                claimedIds={claimedIds}
                bookmarkedIds={bookmarkedIds}
                completedSteps={completedSteps}
                keywordRules={keywordRules}
                pushRules={pushRules}
                onTogglePushRule={onTogglePushRule}
                onOpenDetail={(item) => onSelectItem(item)}
                onResetProgress={onResetProgress}
                onGenerateSyncCode={onGenerateSyncCode}
                onImportSyncCode={onImportSyncCode}
                onCopyText={onCopyText}
              />
            )}
          </>
        )}
        </div>
      </main>

      {/* Fixed Bottom 4-Tab Bar (hidden on detail subpage, <=15% mobile sticky cap with safe-area padding) */}
      {!selectedItem && (
        <div className="fixed lg:absolute bottom-0 inset-x-0 z-30 pb-[env(safe-area-inset-bottom)] pointer-events-none">
          <nav aria-label="小程序底部导航" className="g-dock pointer-events-auto">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`g-tab ${active ? 'g-tab-on' : ''}`}
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.6 : 2} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Authentic WeChat Capsule Action Sheet */}
      {capsuleMenuOpen && (
        <div
          className="fixed lg:absolute inset-0 z-50 flex items-end bg-black/50 backdrop-blur-[2px]"
          onClick={() => setCapsuleMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-[#F6F7F8] dark:bg-[#14181F] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="小程序菜单"
          >
            <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto" />
            <div className="px-1">
              <p className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">拾贝雷达</p>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                每日羊毛与教程 · 数据渠道由 freebie-radar 驱动
              </p>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCapsuleMenuOpen(false);
                  onShowToast('已生成小程序分享卡片');
                }}
                className="flex flex-col items-center gap-1.5 py-2 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1E2530] flex items-center justify-center text-zinc-800 dark:text-zinc-200 border border-zinc-200/70 dark:border-zinc-800">
                  <Share2 className="w-5 h-5" />
                </span>
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">转发好友</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleDark();
                  setCapsuleMenuOpen(false);
                }}
                className="flex flex-col items-center gap-1.5 py-2 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1E2530] flex items-center justify-center text-zinc-800 dark:text-zinc-200 border border-zinc-200/70 dark:border-zinc-800">
                  {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                </span>
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  {isDark ? '浅色模式' : '深色模式'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCapsuleMenuOpen(false);
                  onCopyText(
                    'https://github.com/ZiChuanLan/freebie-radar',
                    '已复制 freebie-radar 项目链接'
                  );
                }}
                className="flex flex-col items-center gap-1.5 py-2 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1E2530] flex items-center justify-center text-zinc-800 dark:text-zinc-200 border border-zinc-200/70 dark:border-zinc-800">
                  <Copy className="w-5 h-5" />
                </span>
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">复制源码源</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCapsuleMenuOpen(false);
                  onSelectItem(null);
                  onChangeTab('today');
                }}
                className="flex flex-col items-center gap-1.5 py-2 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-2xl bg-white dark:bg-[#1E2530] flex items-center justify-center text-zinc-800 dark:text-zinc-200 border border-zinc-200/70 dark:border-zinc-800">
                  <Home className="w-5 h-5" />
                </span>
                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">回到首页</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCapsuleMenuOpen(false)}
              className="w-full h-[46px] rounded-2xl bg-white dark:bg-[#1E2530] text-[14px] font-medium text-zinc-800 dark:text-zinc-200 border border-zinc-200/70 dark:border-zinc-800 cursor-pointer"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Subtle WeChat-Native Center/Top Toast */}
      {toastMessage && (
        <div className="fixed lg:absolute top-[74px] inset-x-4 z-50 flex justify-center pointer-events-none">
          <div className="px-4 py-2 rounded-xl bg-zinc-900/92 dark:bg-zinc-100/95 text-white dark:text-zinc-900 text-[13px] font-medium shadow-lg">
            {toastMessage}
          </div>
        </div>
      )}
    </div>
  );
};







