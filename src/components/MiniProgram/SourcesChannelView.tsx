import React, { useState } from 'react';
import { BellPlus, Plus, Radio, ShieldBan, X } from 'lucide-react';
import { CATEGORY_LABELS } from '../../data/freebieRadarData';
import { FreebieItem, KeywordRules, RadarSource } from '../../types/radar';
import {
  SUGGESTED_BLOCK_KEYWORDS,
  SUGGESTED_SUBSCRIBE_KEYWORDS,
} from '../../utils/syncBackup';

interface SourcesChannelViewProps {
  sources: RadarSource[];
  keywordRules: KeywordRules;
  subTab?: 'channels' | 'keywords';
  onChangeSubTab?: (tab: 'channels' | 'keywords') => void;
  subscribedHitCount: number;
  blockedHitCount: number;
  onToggleSource: (sourceId: string) => void;
  onAddCustomSource: (source: RadarSource, fetchedItems?: FreebieItem[]) => void;
  onAddKeyword: (kind: 'subscribe' | 'block', keyword: string) => void;
  onRemoveKeyword: (kind: 'subscribe' | 'block', keyword: string) => void;
  onCopyText: (value: string, message: string) => void;
}

const GROUPS: Array<RadarSource['group']> = [
  '开发者社区',
  '游戏与软件限免',
  '开源与资讯 RSS',
];

export const SourcesChannelView: React.FC<SourcesChannelViewProps> = ({
  sources,
  keywordRules,
  subTab,
  onChangeSubTab,
  subscribedHitCount,
  blockedHitCount,
  onToggleSource,
  onAddCustomSource,
  onAddKeyword,
  onRemoveKeyword,
  onCopyText,
}) => {
  const [localSubTab, setLocalSubTab] = useState<'channels' | 'keywords'>('channels');
  const activeSubTab = subTab ?? localSubTab;
  const setActiveSubTab = (next: 'channels' | 'keywords') => {
    setLocalSubTab(next);
    onChangeSubTab?.(next);
  };
  const [sheetOpen, setSheetOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customGroup, setCustomGroup] = useState<RadarSource['group']>('开源与资讯 RSS');
  const [customUrl, setCustomUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [subInput, setSubInput] = useState('');
  const [blockInput, setBlockInput] = useState('');

  const enabledCount = sources.filter((s) => s.enabled).length;
  const connectedSourcesCount = sources.filter((source) => source.implementationStatus === 'live').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = customName.trim();
    if (!trimmedName) return;

    const sourceId = `custom-${Date.now()}`;
    const trimmedUrl = customUrl.trim();
    setFormError(null);

    let fetchedItems: FreebieItem[] = [];
    if (trimmedUrl) {
      setSubmitting(true);
      try {
        const res = await fetch('/api/sources/preview-rss', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: trimmedUrl,
            sourceId,
            sourceName: trimmedName,
            sourceGroup: customGroup,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFormError(data.error || '无法解析该 RSS 订阅源');
          setSubmitting(false);
          return;
        }
        fetchedItems = Array.isArray(data.items) ? data.items : [];
      } catch {
        setFormError('网络请求失败，请检查订阅链接后重试');
        setSubmitting(false);
        return;
      }
      setSubmitting(false);
    }

    const newSource: RadarSource = {
      id: sourceId,
      name: trimmedName,
      group: customGroup,
      parserType: 'RSS 订阅',
      implementationStatus: trimmedUrl ? 'preview' : 'planned',
      enabled: true,
      todayCount: fetchedItems.length,
      categories: ['software', 'dev'],
      description: trimmedUrl
        ? `一次性 RSS 预览：${trimmedUrl}`
        : '自定义来源占位，尚未接入抓取。',
      repoSeedPath: 'custom/rss-user-defined.json',
    };

    onAddCustomSource(newSource, fetchedItems);
    setCustomName('');
    setCustomUrl('');
    setSheetOpen(false);
  };

  const handleAddSubKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const kw = subInput.trim();
    if (!kw) return;
    onAddKeyword('subscribe', kw);
    setSubInput('');
  };

  const handleAddBlockKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const kw = blockInput.trim();
    if (!kw) return;
    onAddKeyword('block', kw);
    setBlockInput('');
  };

  return (
    <div className="px-4 pt-4 pb-24 space-y-5 relative">
      {/* Sub-navigation: Data Sources vs Keyword Rules */}
      <div className="grid grid-cols-2 gap-1 p-1.5 rounded-full bg-white border-2 border-[#e6e2da] shadow-[0_6px_0_#e6e2da]">
        <button
          type="button"
          onClick={() => setActiveSubTab('channels')}
          className={`min-h-[38px] rounded-full text-[13px] transition-colors cursor-pointer ${
            activeSubTab === 'channels'
              ? 'bg-[#ff6b2c] text-white font-extrabold shadow-[0_4px_0_rgba(0,0,0,0.14)]'
              : 'text-[var(--ink-muted)] font-bold hover:text-[var(--ink-strong)]'
          }`}
        >
          数据源开关 ({enabledCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('keywords')}
          className={`min-h-[38px] rounded-full text-[13px] transition-colors cursor-pointer ${
            activeSubTab === 'keywords'
              ? 'bg-[#ff6b2c] text-white font-extrabold shadow-[0_4px_0_rgba(0,0,0,0.14)]'
              : 'text-[var(--ink-muted)] font-bold hover:text-[var(--ink-strong)]'
          }`}
        >
          订阅与屏蔽 ({keywordRules.subscribe.length + keywordRules.block.length})
        </button>
      </div>

      {activeSubTab === 'channels' ? (
        <>
          {/* Freebie-Radar Architecture Overview Card */}
          <div className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] text-[var(--ink-secondary)]">
                  内置采集引擎 · ZiChuanLan/freebie-radar
                </p>
                <h3 className="mt-1 text-[17px] font-semibold tracking-tight text-[var(--ink-strong)]">
                  已实现采集 {connectedSourcesCount}/{sources.length} 个来源
                </h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  onCopyText(
                    'https://github.com/ZiChuanLan/freebie-radar',
                    '已复制 freebie-radar 仓库地址'
                  )
                }
                className="min-h-[36px] px-3 rounded-full bg-[#f2f0eb] text-[12px] font-medium text-[var(--ink-secondary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                复制仓库
              </button>
            </div>

            <p className="mt-2.5 text-[13px] leading-[1.55] text-[var(--ink-secondary)]">
              关闭任意渠道后，「今日雷达」列表将即时隐藏对应来源。切换到上方「订阅与屏蔽」可配置个人关键词黑名单。
            </p>

            <div className="mt-3.5 pt-3 border-t border-[#f4f1ea] flex items-center justify-between text-[12px] text-[var(--ink-secondary)] font-mono-num">
              <span>正在显示 {enabledCount} 个来源</span>
              <span>{connectedSourcesCount} 个来源有采集器</span>
            </div>
          </div>

          {/* Grouped Channel Toggle Lists */}
          {GROUPS.map((group) => {
            const groupSources = sources.filter((s) => s.group === group);
            if (groupSources.length === 0) return null;

            return (
              <section key={group} className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h4 className="text-[13px] font-semibold text-[var(--ink-secondary)]">
                    {group}
                  </h4>
                  <span className="text-[12px] text-[var(--ink-muted)] font-mono-num">
                    {groupSources.filter((source) => source.implementationStatus === 'live').length}/{groupSources.length} 已实现采集
                  </span>
                </div>

                <div className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card  overflow-hidden">
                  {groupSources.map((source) => (
                    <div
                      key={source.id}
                      className="px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--ink-strong)]">
                          <span className="truncate">{source.name}</span>
                        </div>
                        <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)] line-clamp-1">
                          {source.description}
                        </p>
                        <div className="mt-1.5 text-[11px] text-[var(--ink-muted)] font-mono-num truncate">
                    {source.implementationStatus === 'live'
                      ? '采集器已实现'
                      : source.implementationStatus === 'preview'
                        ? '仅预览本次抓取'
                        : '采集尚未接入'}
                    {' · '}{source.parserType} · {source.categories.map((c) => CATEGORY_LABELS[c]).join(' / ')}
                        </div>
                      </div>

                      {/* Tactile 44px Hitbox WeChat Switch */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={source.enabled}
                        aria-label={`${source.enabled ? '隐藏' : '显示'} ${source.name} 来源内容`}
                        onClick={() => onToggleSource(source.id)}
                        className="min-w-[52px] min-h-[44px] flex items-center justify-end shrink-0 cursor-pointer"
                      >
                        <span
                          className={`w-[46px] h-[26px] rounded-full p-0.5 transition-colors flex items-center ${
                            source.enabled
                              ? 'accent-bg justify-end'
                              : 'bg-[var(--oat-deep)] justify-start'
                          }`}
                        >
                          <span className="w-[22px] h-[22px] rounded-full bg-white shadow-xs transition-transform" />
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}

          {/* Add Custom RSS Trigger */}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="w-full min-h-[48px] rounded-[18px] border border-dashed border-[#e6e2da] bg-transparent text-[15px] font-extrabold text-[var(--ink-secondary)] flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>添加自定义 RSS / 渠道源</span>
          </button>
        </>
      ) : (
        /* Keyword Subscribe & Blocklist Dual Rules Engine */
        <div className="space-y-4">
          {/* 1. Subscribed Keywords Card */}
          <section className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellPlus className="w-4 h-4 accent-text shrink-0" />
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--ink-strong)]">
                    关键词订阅（优先高亮与筛选）
                  </h3>
                  <p className="text-[12px] text-[var(--ink-secondary)] font-mono-num">
                    当前首页命中 {subscribedHitCount} 条线索
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleAddSubKeyword} className="flex items-center gap-2">
              <input
                type="text"
                value={subInput}
                onChange={(e) => setSubInput(e.target.value)}
                maxLength={24}
                placeholder="输入关注词，如 DeepSeek / 免费域名"
                className="flex-1 h-[42px] px-3 rounded-[12px] bg-[#f2f0eb] border border-transparent text-[13px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--mist-300)]"
              />
              <button
                type="submit"
                className="h-[42px] px-3.5 rounded-xl accent-bg text-white text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                添加
              </button>
            </form>

            {/* Active Subscribe Rules (Interactive removable buttons) */}
            {keywordRules.subscribe.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {keywordRules.subscribe.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => onRemoveKeyword('subscribe', kw)}
                    aria-label={`移除订阅词 ${kw}`}
                    className="min-h-[34px] px-3 rounded-lg accent-soft-bg accent-text text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{kw}</span>
                    <X className="w-3 h-3 opacity-75" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-[var(--ink-muted)]">
                暂未设置订阅词，点下方快捷词即可快速关注。
              </p>
            )}

            <div className="pt-2 border-t border-[#f4f1ea] space-y-1.5">
              <span className="block text-[11px] text-[var(--ink-muted)]">
                常用推荐订阅词（点击一键添加）
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_SUBSCRIBE_KEYWORDS.filter(
                  (kw) => !keywordRules.subscribe.includes(kw)
                ).map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => onAddKeyword('subscribe', kw)}
                    className="min-h-[32px] px-2.5 rounded-full border border-[#e6e2da] text-[12px] text-[var(--ink-muted)] hover:bg-[#f2f0eb] cursor-pointer"
                  >
                    + {kw}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 2. Blocked Keywords / Noise Blacklist Card */}
          <section className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldBan className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--ink-strong)]">
                    关键词屏蔽（个人黑名单降噪）
                  </h3>
                  <p className="text-[12px] text-[var(--ink-secondary)] font-mono-num">
                    当前已自动拦截 {blockedHitCount} 条不感兴趣线索
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleAddBlockKeyword} className="flex items-center gap-2">
              <input
                type="text"
                value={blockInput}
                onChange={(e) => setBlockInput(e.target.value)}
                maxLength={24}
                placeholder="输入屏蔽词，如 仅限新用户 / 年付"
                className="flex-1 h-[42px] px-3 rounded-[12px] bg-[#f2f0eb] border border-transparent text-[13px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--mist-300)]"
              />
              <button
                type="submit"
                className="h-[42px] px-3.5 rounded-full bg-[var(--ink-strong)] text-[#FBFAF7] text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                屏蔽
              </button>
            </form>

            {keywordRules.block.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {keywordRules.block.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => onRemoveKeyword('block', kw)}
                    aria-label={`移除屏蔽词 ${kw}`}
                    className="min-h-[34px] px-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{kw}</span>
                    <X className="w-3 h-3 opacity-75" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-[var(--ink-muted)]">
                当前未设置屏蔽词，全部合规线索都会展示。
              </p>
            )}

            <div className="pt-2 border-t border-[#f4f1ea] space-y-1.5">
              <span className="block text-[11px] text-[var(--ink-muted)]">
                常见降噪屏蔽词（点击一键屏蔽）
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_BLOCK_KEYWORDS.filter(
                  (kw) => !keywordRules.block.includes(kw)
                ).map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => onAddKeyword('block', kw)}
                    className="min-h-[32px] px-2.5 rounded-full border border-[#e6e2da] text-[12px] text-[var(--ink-muted)] hover:bg-[#f2f0eb] cursor-pointer"
                  >
                    - {kw}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Bottom Sheet for Adding Custom RSS Channel */}
      {sheetOpen && (
        <div className="fixed lg:absolute inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px]">
          <div
            className="w-full rounded-t-[28px] bg-[var(--canvas)] border-t border-[#f4f1ea] px-5 pt-3 pb-6"
            role="dialog"
            aria-modal="true"
            aria-label="新增自定义渠道源"
          >
            <div className="w-10 h-1 rounded-full bg-[var(--oat-deep)] mx-auto mb-4" />

            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 accent-text" />
                <h4 className="text-[16px] font-semibold text-[var(--ink-strong)]">
                  新增自定义 RSS 源
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="关闭弹窗"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-strong)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1.5">
                  渠道名称
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="例如：AppSo 每日限免 / 独立开发周刊"
                  className="w-full h-[44px] px-3.5 rounded-[12px] bg-[#f2f0eb] border border-transparent text-[14px] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--mist-300)]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1.5">
                  分组归属
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {GROUPS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setCustomGroup(g)}
                      className={`min-h-[38px] px-2 rounded-xl text-[12px] font-medium border transition-colors cursor-pointer ${
                        customGroup === g
                          ? 'accent-border accent-soft-bg accent-text'
                          : 'border-[#e6e2da] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1.5">
                  RSS / Atom 订阅链接（选填）
                </label>
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://example.com/feed.xml"
                  className="w-full h-[44px] px-3.5 rounded-[12px] bg-[#f2f0eb] border border-transparent text-[14px] font-mono-num text-[var(--ink-primary)] focus:outline-none focus:border-[var(--mist-300)]"
                />
              </div>

              {formError && (
                <p className="text-[12px] text-red-600 dark:text-red-400 leading-relaxed">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-[48px] rounded-xl accent-bg text-white text-[14px] font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? '正在拉取并解析 RSS...' : '加入雷达订阅列表'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};





