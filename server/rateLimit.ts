/**
 * 进程内固定窗口限流
 *
 * 目的：POST /api/search/log 与 /api/radar/feedback 是匿名可写的，
 * 没有限流时一条脚本就能把内存与磁盘写满（热词 500 上限会被反复冲刷，
 * 投票则直接污染社区数据）。
 *
 * 为什么用固定窗口而不是滑动窗口：实现简单、内存恒定（每个 key 一个计数器），
 * 代价是窗口边界处可能放行 2 倍流量。对本场景（防刷，不做出精确 SLA）够用。
 *
 * 单实例前提：多副本时各实例独立计数，实际阈值会放大 N 倍。
 * 若要多副本严格限流，把计数器换成 Redis INCR + EXPIRE。
 */

import type { NextFunction, Request, Response } from 'express';
import { logger } from './logger';

export interface RateLimitOptions {
  /** 窗口长度（毫秒） */
  windowMs: number;
  /** 窗口内允许的最大请求数 */
  max: number;
  /** 计数键前缀，不同接口独立计数 */
  name: string;
  /** 触发限流时返回的提示 */
  message?: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/** 最多跟踪多少个不同来源，防止被伪造 IP 撑爆内存 */
const MAX_BUCKETS = 20000;

const buckets = new Map<string, Bucket>();

/** 定期清理过期桶，避免长期运行后内存只增不减 */
let sweeper: ReturnType<typeof setInterval> | null = null;

function ensureSweeper(): void {
  if (sweeper) return;
  sweeper = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, 60_000);
  if (typeof sweeper.unref === 'function') sweeper.unref();
}

function clientKey(req: Request, name: string): string {
  // req.ip 受 trust proxy 影响；未配置代理时为直连地址
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return `${name}:${ip}`;
}

export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, max, name, message } = options;
  ensureSweeper();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();
    const key = clientKey(req, name);

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      if (buckets.size >= MAX_BUCKETS) {
        // 容量打满时先清过期桶，仍超限就放弃限流而不是拒绝服务
        for (const [k, b] of buckets) {
          if (b.resetAt <= now) buckets.delete(k);
        }
        if (buckets.size >= MAX_BUCKETS) {
          logger.warn('rate_limit_capacity_exceeded', { name, size: buckets.size });
          next();
          return;
        }
      }
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(retryAfterSec));
      logger.warn('rate_limit_exceeded', {
        name,
        ip: req.ip,
        path: req.path,
        retryAfterSec,
      });
      res.status(429).json({
        error: message || '请求过于频繁，请稍后再试',
        retryAfterSec,
      });
      return;
    }

    next();
  };
}

/** 供测试与运维使用 */
export function resetRateLimitBuckets(): void {
  buckets.clear();
}

export function getRateLimitBucketCount(): number {
  return buckets.size;
}