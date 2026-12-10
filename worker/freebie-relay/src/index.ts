/**
 * freebie-radar 中转 Worker
 *
 * 作用：Cloudflare 的出口能访问国内直连不了的一批源（linux.do、Telegram、
 * rsshub 等），本 Worker 负责去抓，本地项目再从 Worker 取回。
 *
 * ⚠️ 这不是一个开放代理。三道闸：
 *   1. 必须带 Authorization: Bearer <RELAY_TOKEN>，否则 401
 *   2. 只能抓 allowlist 里的 host（由源目录生成），其它一律 403
 *   3. 响应体积上限 3MB，且只允许 GET / http(s)
 * 少任何一道，这个 Worker 都会变成别人白嫖的公开翻墙出口，且账单算你头上。
 *
 * 接口：
 *   GET /health          → { ok: true }
 *   GET /p?u=<encoded>   → 抓取并原样返回上游响应（content-type 透传）
 *
 * 为什么只做「透传」不做解析：解析逻辑放在本地后端，那里有完整测试；
 * Worker 保持薄，出错面小，改解析不用重新部署。
 */

interface Env {
  RELAY_TOKEN: string;
  ALLOWED_HOSTS: string; // 逗号分隔，wrangler.toml 里注入
}

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const CACHE_TTL_SEC = 60;

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extra,
    },
  });
}

function allowedHosts(env: Env): Set<string> {
  return new Set(
    (env.ALLOWED_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return json({ ok: true, hosts: allowedHosts(env).size });
    }

    if (url.pathname !== '/p') {
      return json({ error: 'not_found' }, 404);
    }

    if (request.method !== 'GET') {
      return json({ error: 'method_not_allowed' }, 405);
    }

    // 闸 1：鉴权。用定长比较避免时序侧信道
    const auth = request.headers.get('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!env.RELAY_TOKEN || !token || !timingSafeEqual(token, env.RELAY_TOKEN)) {
      return json({ error: 'unauthorized' }, 401);
    }

    const target = url.searchParams.get('u');
    if (!target) {
      return json({ error: 'missing_u' }, 400);
    }

    let targetUrl: URL;
    try {
      targetUrl = new URL(target);
    } catch {
      return json({ error: 'bad_url' }, 400);
    }

    if (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') {
      return json({ error: 'bad_protocol' }, 400);
    }

    // 闸 2：域名白名单
    if (!allowedHosts(env).has(targetUrl.hostname.toLowerCase())) {
      return json({ error: 'host_not_allowed', host: targetUrl.hostname }, 403);
    }

    // 缓存键按目标 URL，避免同一源被反复抓
    const cache = caches.default;
    const cacheKey = new Request(`https://relay-cache.internal/${encodeURIComponent(target)}`, {
      method: 'GET',
    });
    const hit = await cache.match(cacheKey);
    if (hit) {
      return hit;
    }

    let upstream: Response;
    try {
      upstream = await fetch(targetUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'user-agent':
            'Mozilla/5.0 (compatible; shibei-radar-relay/1.0; +https://github.com/ZiChuanLan/freebie-radar)',
          accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*',
        },
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : 'fetch_error';
      return json({ error: 'upstream_failed', reason: name }, 502);
    }

    // 跟随重定向后再核一次白名单：否则白名单域名可以把我们跳到任意地址
    const finalUrl = new URL(upstream.url || targetUrl.toString());
    if (!allowedHosts(env).has(finalUrl.hostname.toLowerCase())) {
      return json({ error: 'redirect_not_allowed', host: finalUrl.hostname }, 403);
    }

    // 闸 3：体积上限
    const declared = Number(upstream.headers.get('content-length') || '0');
    if (declared > MAX_BYTES) {
      return json({ error: 'too_large', bytes: declared }, 413);
    }

    const body = await upstream.text();
    if (body.length > MAX_BYTES) {
      return json({ error: 'too_large', bytes: body.length }, 413);
    }

    const response = new Response(body, {
      status: upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') || 'application/octet-stream',
        'cache-control': `public, max-age=${CACHE_TTL_SEC}`,
        'x-relay-final-host': finalUrl.hostname,
      },
    });

    if (upstream.ok) {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    return response;
  },
};

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}