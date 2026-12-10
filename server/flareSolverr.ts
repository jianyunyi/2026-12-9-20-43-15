/**
 * FlareSolverr 客户端
 *
 * linux.do 挂在 Cloudflare 后面，普通 fetch 和 Worker 都会拿到
 * "Just a moment…" 挑战页——它要求在浏览器里执行 JS 才能拿到 cf_clearance。
 * FlareSolverr 就是干这个的：跑一个真浏览器解盾，把结果吐给我们。
 *
 * 上游 freebie-radar 用的也是这个方案，见其 docs/data-sources.md。
 *
 * 配置：FLARESOLVERR_URL，默认 http://127.0.0.1:8191
 */

const DEFAULT_URL = 'http://127.0.0.1:8191';
/** 解盾可能要十几秒，留足余量 */
const SOLVE_TIMEOUT_MS = 90_000;

export function flareSolverrUrl(): string {
  return (process.env.FLARESOLVERR_URL || DEFAULT_URL).trim().replace(/\/+$/, '');
}

export function isFlareSolverrConfigured(): boolean {
  return Boolean(flareSolverrUrl());
}

interface FlareSolverrResponse {
  status?: string;
  message?: string;
  solution?: {
    status?: number;
    response?: string;
    cookies?: Array<{ name: string; value: string }>;
  };
}

/**
 * 让 FlareSolverr 取回页面/接口正文。
 *
 * 注意：对 JSON 接口，FlareSolverr 会把响应包进 `<html><body><pre>…</pre>`，
 * 必须先剥出来再交给 JSON.parse——这一步在文档里写得很轻，实际不做就全挂。
 */
export async function solveAndFetch(targetUrl: string): Promise<string> {
  const endpoint = `${flareSolverrUrl()}/v1`;

  const res = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(SOLVE_TIMEOUT_MS),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cmd: 'request.get',
      url: targetUrl,
      maxTimeout: SOLVE_TIMEOUT_MS - 10_000,
    }),
  });

  if (!res.ok) {
    throw new Error(`FLARESOLVERR_HTTP_${res.status}`);
  }

  const payload = (await res.json()) as FlareSolverrResponse;

  if (payload.status !== 'ok') {
    throw new Error(`FLARESOLVERR_${payload.status || 'unknown'}: ${payload.message || ''}`.trim());
  }

  const raw = payload.solution?.response;
  if (typeof raw !== 'string' || !raw) {
    throw new Error('FLARESOLVERR_EMPTY');
  }

  return unwrapPre(raw);
}

/** FlareSolverr 会把 JSON 响应包进 <pre>，这里剥掉外壳 */
export function unwrapPre(raw: string): string {
  const trimmed = raw.trimStart();

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return trimmed;
  }

  const pre = trimmed.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  if (pre) {
    return pre[1]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .trim();
  }

  return trimmed;
}

export async function flareSolverrHealth(): Promise<{ ok: boolean; reason?: string }> {
  try {
    const res = await fetch(`${flareSolverrUrl()}/health`, { signal: AbortSignal.timeout(6000) });
    return { ok: res.ok, reason: res.ok ? undefined : `HTTP_${res.status}` };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.name : 'error' };
  }
}