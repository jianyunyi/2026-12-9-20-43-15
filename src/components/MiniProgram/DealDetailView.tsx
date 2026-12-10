import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  QrCode,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  KIND_LABELS,
  OBTAIN_LABELS,
} from '../../data/freebieRadarData';
import {
  FeedbackDelta,
  FeedbackVote,
  FreebieItem,
} from '../../types/radar';
import {
  computeItemFeedbackStats,
  getRemainingCountdown,
} from '../../utils/freshness';
import { getDataOriginLabel } from '../../utils/provenance';
import { BrowserTransferSheet } from './BrowserTransferSheet';
import { ResilientImage } from './ResilientImage';

interface DealDetailViewProps {
  item: FreebieItem;
  completedStepIds: string[];
  isClaimed: boolean;
  isBookmarked: boolean;
  userVote: FeedbackVote | null;
  feedbackDelta?: FeedbackDelta;
  nowMs: number;
  onToggleStep: (stepId: string) => void;
  onSetAllSteps: (stepIds: string[]) => void;
  onToggleClaim: () => void;
  onToggleBookmark: () => void;
  onVoteFeedback: (vote: FeedbackVote) => void;
  onCopyText: (value: string, message: string) => void;
}

export const DealDetailView: React.FC<DealDetailViewProps> = ({
  item,
  completedStepIds,
  isClaimed,
  isBookmarked,
  userVote,
  feedbackDelta,
  nowMs,
  onToggleStep,
  onSetAllSteps,
  onToggleClaim,
  onToggleBookmark,
  onVoteFeedback,
  onCopyText,
}) => {
  const [transferSheetOpen, setTransferSheetOpen] = useState(false);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);

  const doneCount = completedStepIds.length;
  const totalSteps = item.steps.length;
  const allStepsDone = totalSteps > 0 && doneCount >= totalSteps;
  const progressPct = totalSteps > 0 ? Math.round((doneCount / totalSteps) * 100) : 0;

  // Reset dismiss state when switching to a different deal or when steps become incomplete again
  const prevItemIdRef = useRef<string>(item.id);
  useEffect(() => {
    if (prevItemIdRef.current !== item.id) {
      prevItemIdRef.current = item.id;
      setNudgeDismissed(false);
      setTransferSheetOpen(false);
    }
  }, [item.id]);

  useEffect(() => {
    if (!allStepsDone) {
      setNudgeDismissed(false);
    }
  }, [allStepsDone]);

  const showClaimNudge = allStepsDone && !isClaimed && !nudgeDismissed;

  const countdown = getRemainingCountdown(item.expiresAt, nowMs);
  const stats = computeItemFeedbackStats(item, feedbackDelta);
  const totalVotes = stats.validCount + stats.expiredCount;
  const validPct = totalVotes > 0 ? Math.round((stats.validCount / totalVotes) * 100) : 100;

  const handleOpenTransferGuide = () => {
    onCopyText(item.entryUrl, '链接已复制，请按中转指引在浏览器打开');
    setTransferSheetOpen(true);
  };

  const handleToggleAllSteps = () => {
    if (allStepsDone) {
      onSetAllSteps([]);
    } else {
      onSetAllSteps(item.steps.map((s) => s.id));
    }
  };

  return (
    <div className="pb-36">
      {/* Optional Cover Photo */}
      {item.coverImage && (
        <div className="aspect-[16/9] w-full bg-[#f2f0eb] overflow-hidden">
          <ResilientImage
            src={item.coverImage}
            alt={item.title}
            fallbackLabel={CATEGORY_LABELS[item.category]}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className="px-4 pt-4 space-y-5">
        {/* Demotion / Likely Expired Notice */}
        {(stats.isLikelyExpired || countdown?.isExpired) && (
          <div className="rounded-[28px] bg-[var(--warm-soft)] border-2 border-[#f5d9c6] px-4 py-3 flex items-start gap-2.5 text-[13px] text-[var(--ink-secondary)]">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-[1.5]">
              {countdown?.isExpired
                ? '该限时活动已超过预计截止时间，已在首页自动降权灰显。'
                : `已有 ${stats.expiredCount} 人反馈该线索可能已失效（失效占比 ${Math.round(
                    stats.expiredRatio * 100
                  )}%），已在首页自动降权，建议先核对官网余量。`}
            </p>
          </div>
        )}

        {/* Live <24h Countdown Strip */}
        {countdown?.isExpiringSoon && !stats.isLikelyExpired && (
          <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-amber-900 dark:text-amber-300">
              <Clock className="w-4 h-4 shrink-0" />
              <span>临期提醒 · 即将截止</span>
            </div>
            <span className="font-mono-num text-[14px] font-semibold text-amber-800 dark:text-amber-200">
              {countdown.clockLabel}
            </span>
          </div>
        )}

        {/* Title & Unboxed Orthogonal Metadata */}
        <header className="space-y-2.5">
          <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[12px] text-[var(--ink-secondary)]">
            <span className="font-medium text-[var(--ink-secondary)]">
              {KIND_LABELS[item.kind]}
            </span>
            <span aria-hidden="true">·</span>
            <span className="accent-text font-medium">{OBTAIN_LABELS[item.obtain]}</span>
            <span aria-hidden="true">·</span>
            <span>{CATEGORY_LABELS[item.category]}</span>
            <span aria-hidden="true">·</span>
            <span>来源 {item.sourceName}</span>
            <span aria-hidden="true">·</span>
            <span>{getDataOriginLabel(item.dataOrigin)}</span>
          </div>

          <h1 className="text-[20px] font-semibold leading-[1.35] tracking-tight text-[var(--ink-strong)] [text-wrap:balance]">
            {item.title}
          </h1>

          <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)]">
            {item.summary}
          </p>

          {/* Compact Key Facts Row */}
          <div className="pt-2 grid grid-cols-3 gap-2 border-t border-[#e6e2da]">
            <div>
              <span className="block text-[11px] text-[var(--ink-muted)]">预估价值</span>
              <span className="mt-0.5 block text-[14px] font-semibold text-[var(--ink-strong)] font-mono-num">
                {item.valueLabel}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[var(--ink-muted)]">有效窗口</span>
              <span className="mt-0.5 block text-[13px] font-medium text-[var(--ink-primary)] font-mono-num truncate">
                {countdown ? countdown.shortLabel : item.expiryText}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[var(--ink-muted)]">实测可用</span>
              <span className="mt-0.5 block text-[13px] font-medium text-[var(--ink-primary)] font-mono-num">
                {stats.validCount} 人有效
              </span>
            </div>
          </div>
        </header>

        {/* WeChat External Link Transfer Card (QR + 3-Step Browser Guide) */}
        <button
          type="button"
          onClick={handleOpenTransferGuide}
          className="w-full g-card px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#f2f0eb] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl accent-soft-bg accent-text flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[var(--ink-strong)] truncate">
                微信外链中转 · 浏览器指引与二维码
              </p>
              <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)] truncate">
                一键复制链接、生成可扫码入口或口令卡片
              </p>
            </div>
          </div>
          <span className="text-[12px] font-medium accent-text whitespace-nowrap shrink-0">
            打开指引 →
          </span>
        </button>

        {/* Interactive Step-by-Step Tutorial Checklist + One-Tap Select All */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-[15px] font-semibold text-[var(--ink-strong)]">
                分步实操清单
              </h3>
              <span className="text-[12px] text-[var(--ink-secondary)] font-mono-num">
                {doneCount}/{totalSteps} ({progressPct}%)
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleAllSteps}
              className={`min-h-[34px] px-2.5 rounded-lg text-[12px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                allStepsDone
                  ? 'text-[var(--ink-secondary)] hover:bg-[#f2f0eb]'
                  : 'accent-soft-bg accent-text'
              }`}
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>{allStepsDone ? '清空勾选' : '一键全选'}</span>
            </button>
          </div>

          <div className="h-1.5 w-full rounded-full bg-[var(--hairline)] overflow-hidden">
            <div
              className="h-full rounded-full accent-bg transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="space-y-2.5">
            {item.steps.map((step, index) => {
              const checked = completedStepIds.includes(step.id);
              const stepNum = String(index + 1).padStart(2, '0');

              return (
                <div
                  key={step.id}
                  className={`rounded-2xl border transition-colors ${
                    checked
                      ? 'bg-[#f2f0eb] border-[#f4f1ea]'
                      : 'g-card'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleStep(step.id)}
                    className="w-full px-4 py-3.5 text-left flex items-start gap-3 cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono-num font-semibold shrink-0 transition-colors ${
                        checked
                          ? 'accent-bg text-white'
                          : 'bg-[#f2f0eb] text-[var(--ink-muted)]'
                      }`}
                    >
                      {checked ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : stepNum}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[14px] font-semibold leading-[1.45] ${
                          checked
                            ? 'text-[var(--ink-muted)] line-through'
                            : 'text-[var(--ink-strong)]'
                        }`}
                      >
                        {step.title}
                      </p>
                      <p className="mt-1 text-[13px] leading-[1.55] text-[var(--ink-secondary)]">
                        {step.detail}
                      </p>
                      {step.tip && (
                        <p className="mt-1.5 text-[12px] accent-text font-medium">
                          要点：{step.tip}
                        </p>
                      )}
                    </div>
                  </button>

                  {step.copyValue && (
                    <div className="px-4 pb-3.5 pt-0 pl-[52px]">
                      <div className="flex items-center justify-between gap-2 rounded-[12px] bg-[#f2f0eb] px-3 py-2">
                        <code className="text-[12px] font-mono-num text-[var(--ink-secondary)] truncate">
                          {step.copyValue}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            onCopyText(step.copyValue!, `${step.copyLabel ?? '参数'}已复制`)
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-[var(--surface)] text-[12px] font-medium text-[var(--mist-ink)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 btn-tactile cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{step.copyLabel ?? '复制'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Precautions / Anti-Risk Section */}
        <section className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-900/50 p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-amber-900 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>避坑与风控提醒</span>
          </div>
          <ul className="space-y-1.5 text-[13px] leading-[1.55] text-amber-900/80 dark:text-amber-200/80">
            {item.precautions.map((note, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="font-mono-num text-[12px] opacity-70 mt-0.5">{idx + 1}.</span>
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Community Freshness Light-Vote Section */}
        <section
          aria-label="实效性反馈投票"
          className="g-card p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold text-[var(--ink-strong)]">
                这条羊毛目前还有效吗？
              </h3>
              <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)] font-mono-num">
                有效率 {validPct}% · 失效反馈 ≥ 30% 将自动降权灰显
              </p>
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-[var(--hairline)] overflow-hidden flex">
            <div
              className="h-full accent-bg transition-all duration-300"
              style={{ width: `${validPct}%` }}
            />
            {validPct < 100 && (
              <div
                className="h-full bg-amber-500/80 transition-all duration-300"
                style={{ width: `${100 - validPct}%` }}
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={() => onVoteFeedback('valid')}
              className={`min-h-[44px] px-3 rounded-xl border text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                userVote === 'valid'
                  ? 'accent-border accent-soft-bg accent-text'
                  : 'border-[#e6e2da] text-[var(--ink-secondary)] hover:bg-[#f2f0eb]'
              }`}
            >
              <ThumbsUp className="w-4 h-4 shrink-0" />
              <span className="font-mono-num">实测有效 ({stats.validCount})</span>
            </button>

            <button
              type="button"
              onClick={() => onVoteFeedback('expired')}
              className={`min-h-[44px] px-3 rounded-xl border text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                userVote === 'expired'
                  ? 'border-amber-500/70 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-[#e6e2da] text-[var(--ink-secondary)] hover:bg-[#f2f0eb]'
              }`}
            >
              <ThumbsDown className="w-4 h-4 shrink-0" />
              <span className="font-mono-num">已失效 ({stats.expiredCount})</span>
            </button>
          </div>
        </section>
      </div>

      {/* Auto-Triggered Completion Nudge Floating Banner */}
      {showClaimNudge && (
        <div className="fixed lg:absolute bottom-[68px] inset-x-3 z-40">
          <div className="rounded-2xl bg-[var(--ink-strong)] text-[#FBFAF7] px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold truncate">
                全部 {totalSteps} 步已完成，计入已领账本？
              </p>
              <p className="text-[11px] text-white/62 font-mono-num">
                本次预估省下 +¥{item.estimatedYuan}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleClaim}
              className="min-h-[36px] px-3.5 rounded-xl accent-bg text-white text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              记入账本
            </button>
            <button
              type="button"
              onClick={() => setNudgeDismissed(true)}
              aria-label="暂不提示"
              className="min-w-[32px] min-h-[32px] flex items-center justify-center text-white/50 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Pinned Sticky Bottom CTA Bar inside Mini Program Viewport */}
      <div className="fixed lg:absolute bottom-0 inset-x-0 z-40 bg-[rgba(251,250,247,0.94)] backdrop-blur-xl border-t border-[#f4f1ea] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleBookmark}
          aria-label={isBookmarked ? '取消收藏' : '收藏教程'}
          className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center btn-tactile shrink-0 cursor-pointer ${
            isBookmarked
              ? 'accent-border accent-soft-bg accent-text'
              : 'border-[#e6e2da] text-[var(--ink-primary)] hover:bg-[#f2f0eb]'
          }`}
        >
          <Bookmark className="w-[18px] h-[18px]" fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>

        <button
          type="button"
          onClick={handleOpenTransferGuide}
          className="h-[44px] px-3.5 rounded-full border border-[#e6e2da] bg-transparent text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[#f2f0eb] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 btn-tactile cursor-pointer"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>外链中转</span>
        </button>

        <button
          type="button"
          onClick={onToggleClaim}
          className={`flex-1 h-[44px] px-4 rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 btn-tactile whitespace-nowrap cursor-pointer ${
            isClaimed
              ? 'bg-[var(--ink-strong)] text-[#FBFAF7]'
              : 'accent-bg text-white'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{isClaimed ? '已完成领取' : '标记已领取'}</span>
        </button>
      </div>

      {/* WeChat External Browser Transfer & QR Bottom Sheet */}
      <BrowserTransferSheet
        item={item}
        open={transferSheetOpen}
        onClose={() => setTransferSheetOpen(false)}
        onCopyText={onCopyText}
      />
    </div>
  );
};




