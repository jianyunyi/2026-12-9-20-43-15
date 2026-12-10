import React, { useState } from 'react';
import { ArrowUpRight, Bookmark, Check } from 'lucide-react';
import { CATEGORY_LABELS, OBTAIN_LABELS } from '../../data/freebieRadarData';
import { FreebieItem } from '../../types/radar';
import { ResilientImage } from './ResilientImage';

interface GuidesLibraryViewProps {
  items: FreebieItem[];
  completedSteps: Record<string, string[]>;
  bookmarkedIds: string[];
  onToggleBookmark: (id: string) => void;
  onOpenDetail: (item: FreebieItem) => void;
}

type DifficultyFilter = '全部' | '入门' | '进阶' | '长期';

export const GuidesLibraryView: React.FC<GuidesLibraryViewProps> = ({
  items,
  completedSteps,
  bookmarkedIds,
  onToggleBookmark,
  onOpenDetail,
}) => {
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('全部');

  const filtered =
    difficulty === '全部' ? items : items.filter((item) => item.difficulty === difficulty);

  const visualGuides = filtered.filter((item) => Boolean(item.coverImage));
  const quickGuides = filtered.filter((item) => !item.coverImage);

  return (
    <div className="relative px-4 pt-5 pb-24">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[260px] mp-veil"
        aria-hidden="true"
      />

      <div className="relative space-y-4">
        {/* 页头 */}
        <div className="g-enter px-0.5">
          <h3 className="text-[23px] font-black tracking-[-0.015em] text-[var(--ink-strong)]">
            实操教程
          </h3>
          <p className="mt-1 text-[12.5px] text-[var(--ink-secondary)]">
            从注册到领取，每步都有可复制的参数
          </p>
        </div>

        {/* 难度分段控件 */}
        <div className="g-enter mp-d1 grid grid-cols-4 gap-1.5 p-1.5 rounded-full bg-white border-2 border-[#e6e2da] shadow-[0_6px_0_#e6e2da]">
          {(['全部', '入门', '进阶', '长期'] as DifficultyFilter[]).map((level) => {
            const active = difficulty === level;
            return (
              <button
                key={level}
                type="button"
                onClick={() => setDifficulty(level)}
                className={`min-h-[34px] rounded-xl text-[12.5px] transition-all whitespace-nowrap cursor-pointer g-press ${
                  active
                    ? 'bg-[#ff6b2c] text-white font-extrabold shadow-[0_4px_0_rgba(0,0,0,0.14)]'
                    : 'text-[var(--ink-muted)] font-bold'
                }`}
              >
                {level}
              </button>
            );
          })}
        </div>

        {/* 图文教程 */}
        {visualGuides.length > 0 && (
          <div className="space-y-3">
            {visualGuides.map((item, idx) => {
              const doneCount = completedSteps[item.id]?.length ?? 0;
              const totalSteps = item.steps.length;
              const pct = totalSteps > 0 ? Math.round((doneCount / totalSteps) * 100) : 0;
              const isSaved = bookmarkedIds.includes(item.id);

              return (
                <article
                  key={item.id}
                  style={{ ['--i' as string]: Math.min(idx, 8) }}
                  className="g-enter rounded-[22px] bg-white dark:bg-[#1A2029] overflow-hidden g-card"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDetail(item)}
                    className="w-full text-left block cursor-pointer group"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#f2f0eb]">
                      <ResilientImage
                        src={item.coverImage}
                        alt={item.title}
                        fallbackLabel={CATEGORY_LABELS[item.category]}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(to top, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.12) 42%, transparent 70%)',
                        }}
                        aria-hidden="true"
                      />
                      <span className="absolute left-3 top-3 inline-flex items-center h-[22px] px-2 rounded-md bg-white/92 text-[10.5px] font-bold text-[var(--mist-ink)]">
                        {item.difficulty}
                      </span>
                      <span className="absolute right-3 bottom-3 inline-flex items-center h-[24px] px-2.5 rounded-md bg-black/38 backdrop-blur-sm text-[11.5px] font-bold text-white font-mono-num">
                        {item.valueLabel}
                      </span>
                    </div>

                    <div className="px-4 pt-3.5 pb-1">
                      <div className="text-[11px] text-[var(--ink-muted)] truncate">
                        {CATEGORY_LABELS[item.category]} · 约 {item.readMinutes} 分钟 · {totalSteps} 步
                      </div>
                      <h4 className="mt-1.5 text-[15.5px] font-semibold leading-[1.42] tracking-tight text-[var(--ink-strong)] line-clamp-2">
                        {item.title}
                      </h4>
                      <p className="mt-1 text-[12px] leading-[1.55] text-[var(--ink-secondary)] line-clamp-2">
                        {item.summary}
                      </p>
                    </div>
                  </button>

                  {/* 进度 + 收藏 */}
                  <div className="px-4 pb-3.5 pt-2.5 flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] font-mono-num mb-1.5">
                        <span>进度 {doneCount}/{totalSteps} 步</span>
                        <span className={pct > 0 ? 'font-bold text-[var(--mist-ink)] dark:text-emerald-300' : ''}>
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--hairline)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--mist-500)] transition-all duration-500 ease-out"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleBookmark(item.id)}
                      aria-label={isSaved ? '取消收藏教程' : '收藏教程'}
                      className={`min-w-[40px] min-h-[40px] -mr-1.5 flex items-center justify-center rounded-xl transition-colors cursor-pointer g-press ${
                        isSaved
                          ? 'accent-text'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
                      }`}
                    >
                      <Bookmark className="w-[17px] h-[17px]" fill={isSaved ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* 速查清单 */}
        {quickGuides.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1 pt-1">
              <h4 className="text-[13px] font-semibold text-[var(--ink-strong)]">
                速查清单
              </h4>
              <span className="text-[11.5px] text-[var(--ink-muted)] font-mono-num">
                {quickGuides.length} 篇
              </span>
            </div>

            <div className="rounded-[22px] bg-white dark:bg-[#1A2029] g-card overflow-hidden">
              {quickGuides.map((item, idx) => {
                const doneCount = completedSteps[item.id]?.length ?? 0;
                const isAllDone = doneCount === item.steps.length && item.steps.length > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenDetail(item)}
                    className={`w-full px-4 py-3.5 text-left flex items-start justify-between gap-3 hover:bg-[#f2f0eb] transition-colors cursor-pointer ${
                      idx > 0 ? 'border-t border-[#f4f1ea]' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                        <span
                          className={`inline-flex items-center h-[20px] px-2 rounded-md text-[10.5px] font-semibold ${
                            item.obtain === 'free'
                              ? 'bg-[var(--mist-50)] text-[var(--mist-ink)] dark:bg-emerald-500/16 dark:text-emerald-300'
                              : 'border-[#e6e2da] text-[var(--ink-muted)]'
                          }`}
                        >
                          {OBTAIN_LABELS[item.obtain]}
                        </span>
                        <span className="truncate">
                          {CATEGORY_LABELS[item.category]} · {item.steps.length} 步
                        </span>
                      </div>
                      <p className="mt-1.5 text-[14px] font-semibold text-[var(--ink-strong)] leading-[1.45] line-clamp-2">
                        {item.title}
                      </p>
                      <div className="mt-1.5 text-[11.5px] text-[var(--ink-muted)] font-mono-num">
                        {isAllDone ? (
                          <span className="inline-flex items-center gap-1 text-[var(--mist-ink)] font-semibold dark:text-emerald-300">
                            <Check className="w-3.5 h-3.5" />
                            全部步骤已完成
                          </span>
                        ) : (
                          <span>
                            已完成 {doneCount}/{item.steps.length} 步 · {item.verifiedCount} 人实测可用
                          </span>
                        )}
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0 mt-1" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {filtered.length === 0 && (
          <div className="mp-pop rounded-[22px] bg-white dark:bg-[#1A2029] g-card px-6 py-12 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-[var(--mist-50)] border border-[rgba(16,42,34,0.07)] flex items-center justify-center text-[22px] text-[var(--mist-ink)]">
              ◎
            </div>
            <p className="text-[14.5px] font-semibold text-[var(--ink-strong)]">
              该难度下暂无教程
            </p>
            <p className="mt-1.5 text-[12.5px] text-[var(--ink-muted)]">试试切换到「全部」看看</p>
          </div>
        )}
      </div>
    </div>
  );
};




