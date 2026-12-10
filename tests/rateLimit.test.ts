import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { createRateLimiter, getRateLimitBucketCount, resetRateLimitBuckets } from '../server/rateLimit.ts';

interface FakeResponse {
  statusCode: number;
  body: unknown;
  headers: Record<string, string>;
  setHeader(name: string, value: string): void;
  status(code: number): FakeResponse;
  json(payload: unknown): FakeResponse;
}

function makeRes(): FakeResponse {
  const res: FakeResponse = {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(name, value) {
      res.headers[name] = value;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

function makeReq(ip: string): Request {
  return { ip, socket: { remoteAddress: ip }, path: '/api/test' } as unknown as Request;
}

describe('rateLimit', () => {
  beforeEach(() => resetRateLimitBuckets());

  it('未超限时放行', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 3, name: 't1' });
    const res = makeRes();
    let called = 0;
    limiter(makeReq('1.1.1.1'), res as unknown as Response, (() => {
      called += 1;
    }) as NextFunction);
    assert.equal(called, 1);
    assert.equal(res.headers['X-RateLimit-Remaining'], '2');
  });

  it('超过阈值返回 429 且带 Retry-After', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, name: 't2' });
    const req = makeReq('2.2.2.2');
    const pass = () => {};

    limiter(req, makeRes() as unknown as Response, pass as NextFunction);
    limiter(req, makeRes() as unknown as Response, pass as NextFunction);

    const res = makeRes();
    let passed = false;
    limiter(req, res as unknown as Response, (() => {
      passed = true;
    }) as NextFunction);

    assert.equal(passed, false, '第 3 次不应放行');
    assert.equal(res.statusCode, 429);
    assert.ok(res.headers['Retry-After']);
    assert.ok((res.body as { error: string }).error.length > 0);
  });

  it('不同 IP 独立计数', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, name: 't3' });
    const pass = () => {};
    limiter(makeReq('3.3.3.3'), makeRes() as unknown as Response, pass as NextFunction);

    const resOther = makeRes();
    let otherPassed = false;
    limiter(makeReq('4.4.4.4'), resOther as unknown as Response, (() => {
      otherPassed = true;
    }) as NextFunction);
    assert.equal(otherPassed, true, '另一个 IP 不应被牵连');
  });

  it('不同接口名互不影响', () => {
    const a = createRateLimiter({ windowMs: 60_000, max: 1, name: 'a' });
    const b = createRateLimiter({ windowMs: 60_000, max: 1, name: 'b' });
    const pass = () => {};
    a(makeReq('5.5.5.5'), makeRes() as unknown as Response, pass as NextFunction);

    let bPassed = false;
    b(makeReq('5.5.5.5'), makeRes() as unknown as Response, (() => {
      bPassed = true;
    }) as NextFunction);
    assert.equal(bPassed, true);
  });

  it('窗口过期后重新计数', async () => {
    const limiter = createRateLimiter({ windowMs: 40, max: 1, name: 't4' });
    const req = makeReq('6.6.6.6');
    const pass = () => {};
    limiter(req, makeRes() as unknown as Response, pass as NextFunction);

    await new Promise((r) => setTimeout(r, 60));

    let passed = false;
    limiter(req, makeRes() as unknown as Response, (() => {
      passed = true;
    }) as NextFunction);
    assert.equal(passed, true, '窗口结束后应放行');
  });

  it('桶数量受上限保护', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1000, name: 't5' });
    const pass = () => {};
    for (let i = 0; i < 50; i += 1) {
      limiter(makeReq(`10.0.0.${i}`), makeRes() as unknown as Response, pass as NextFunction);
    }
    assert.equal(getRateLimitBucketCount(), 50);
  });
});