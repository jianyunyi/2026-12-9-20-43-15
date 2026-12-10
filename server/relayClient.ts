/**
 * 中转客户端：通过 Cloudflare Worker 抓取国内直连不了的源
 *
 * 策略是「先直连，失败再走中转」：
 * 大多数源本地能直接抓（46/78 实测可达），没必要每次都绕一圈 Cloudflare，
 * 那样既慢又费额度。只有直连失败（超时/拒绝/403）时才回退到 Worker。
 *
 * 需要配置：
 *   RELAY_URL    Worker 地址，如 https://freebie-relay.example.workers.dev
 *   RELAY_TOKEN  与 Worker 里 wrangler secret 注入的一致
 *   RELAY_ONLY=1 可选：所有源都走中转（等同于把本机当纯消费端）
 */

const RELAY_TIMEOUT_MS = 15_000;

export function relayUrl(): string {
  return (process.env.RELAY_URL || '').trim().replace(/\/+$/, '');
}

export function isRelayConfigured(): boolean {
  return Boolean(relayUrl() && (process.env.RELAY_TOKEN || '').trim());
}

export function isRelayOnly(): boolean {
  return process.env.RELAY_ONLY === '1';
}

/** 通过 Worker 取回上游原文；抛错表示中转本身不可用 */
export async function fetchViaRelay(targetUrl: string): Promise<string> {
  const base = relayUrl();
  const token = (process.env.RELAY_TOKEN || '').trim();

  if (!base || !token) {
    throw new Error('RELAY_NOT_CONFIGURED');
  }

  const endpoint = `${base}/p?u=${encodeURIComponent(targetUrl)}`;

  const res = await fetch(endpoint, {
    signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 401) throw new Error('RELAY_UNAUTHORIZED');
  if (res.status === 403) throw new Error('RELAY_HOST_NOT_ALLOWED');
  if (res.status === 413) throw new Error('RELAY_TOO_LARGE');
  if (!res.ok) throw new Error(`RELAY_HTTP_${res.status}`);

  return res.text();
}

/** 中转是否健康（可选探活） */
export async function relayHealth(): Promise<{ ok: boolean; hosts?: number; reason?: string }> {
  const base = relayUrl();
  if (!base) return { ok: false, reason: 'RELAY_NOT_CONFIGURED' };

  try {
    const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return { ok: false, reason: `HTTP_${res.status}` };
    const body = (await res.json()) as { ok?: boolean; hosts?: number };
    return { ok: Boolean(body.ok), hosts: body.hosts };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.name : 'error' };
  }
}