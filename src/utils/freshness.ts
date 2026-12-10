import { FeedbackDelta, FreebieItem, ItemFeedbackStats } from '../types/radar';

export interface RemainingCountdown {
  isExpiringSoon: boolean;
  isExpired: boolean;
  remainingMs: number;
  hours: number;
  minutes: number;
  seconds: number;
  shortLabel: string;
  clockLabel: string;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function getRemainingCountdown(
  expiresAt: string | undefined,
  nowMs: number
): RemainingCountdown | null {
  if (!expiresAt) return null;
  const targetMs = Date.parse(expiresAt);
  if (Number.isNaN(targetMs)) return null;

  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return {
      isExpiringSoon: false,
      isExpired: true,
      remainingMs: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      shortLabel: '已截止',
      clockLabel: '00:00:00',
    };
  }

  const totalSec = Math.floor(diff / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  const isExpiringSoon = diff <= TWENTY_FOUR_HOURS_MS;
  const shortLabel =
    hours >= 24
      ? `剩 ${Math.floor(hours / 24)} 天 ${hours % 24} 小时`
      : hours > 0
        ? `剩 ${hours} 小时 ${pad(minutes)} 分`
        : `仅剩 ${minutes} 分 ${pad(seconds)} 秒`;

  return {
    isExpiringSoon,
    isExpired: false,
    remainingMs: diff,
    hours,
    minutes,
    seconds,
    shortLabel,
    clockLabel: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
  };
}

export function computeItemFeedbackStats(
  item: FreebieItem,
  delta?: FeedbackDelta
): ItemFeedbackStats {
  const validCount = Math.max(0, (item.verifiedCount || 0) + (delta?.validDelta ?? 0));
  const expiredCount = Math.max(0, (item.expiredReports || 0) + (delta?.expiredDelta ?? 0));
  const total = validCount + expiredCount;
  const expiredRatio = total > 0 ? expiredCount / total : 0;

  // Auto-demote & dim when community expired feedback reaches meaningful threshold
  const isLikelyExpired = expiredCount >= 3 && expiredRatio >= 0.3;

  return {
    validCount,
    expiredCount,
    expiredRatio,
    isLikelyExpired,
  };
}
