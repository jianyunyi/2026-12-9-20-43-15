/**
 * 探测内置 RSS 源的可达性
 *
 * 上游 117 个源里有 78 条 RSS。但上游文档明确记录：国内家宽访问
 * rsshub.app / Telegram / linux.do 等会直接连接超时。所以不能"声明即启用"，
 * 必须先实测，只启用真正连得上的那批。
 *
 * 输出: config/sources-reachable.json
 *   { probedAt, reachable: [...], unreachable: [...] }
 *
 * 判定标准：HTTP 200 且响应体前 2KB 里能看出是 feed
 * （含 <rss / <feed / <?xml）。
 */

import fs from 'node:fs';

const IN = 'config/sources-catalog.json';
const OUT = 'config/sources-reachable.json';

const TIMEOUT_MS = Number(process.env.PROBE_TIMEOUT_MS || 9000);
const CONCURRENCY = Number(process.env.PROBE_CONCURRENCY || 12);

const catalog = JSON.parse(fs.readFileSync(IN, 'utf8'));

const targets = [];
for (const entry of catalog) {
  if (entry.kind !== 'rss') continue;
  for (const url of entry.urls || []) {
    targets.push({ id: entry.id, name: entry.name, enabled: entry.enabled, url });
  }
}

console.log(`待探测 RSS 入口: ${targets.length}（来自 ${new Set(targets.map((t) => t.id)).size} 个源）`);

function looksLikeFeed(text) {
  const head = text.slice(0, 2048).toLowerCase();
  return head.includes('<rss') || head.includes('<feed') || head.includes('<?xml') || head.includes('<rdf');
}

async function probe(target) {
  const startedAt = Date.now();
  try {
    const res = await fetch(target.url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        // 不少源对无 UA 的请求直接 403
        'User-Agent': 'Mozilla/5.0 (compatible; shibei-radar/1.0; +https://github.com/ZiChuanLan/freebie-radar)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
      },
    });

    const text = await res.text();
    const ok = res.status === 200 && looksLikeFeed(text);

    return {
      ...target,
      ok,
      status: res.status,
      bytes: Buffer.byteLength(text),
      ms: Date.now() - startedAt,
      reason: ok ? null : res.status !== 200 ? `HTTP ${res.status}` : '响应不是 feed',
      sample: ok ? text.slice(0, 160).replace(/\s+/g, ' ').trim() : null,
    };
  } catch (error) {
    const name = error?.name === 'TimeoutError' ? 'timeout' : error?.cause?.code || error?.code || 'error';
    return {
      ...target,
      ok: false,
      status: null,
      bytes: 0,
      ms: Date.now() - startedAt,
      reason: String(name),
      sample: null,
    };
  }
}

const results = [];
let cursor = 0;

async function worker() {
  while (cursor < targets.length) {
    const index = cursor;
    cursor += 1;
    results.push(await probe(targets[index]));
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));

const reachable = results.filter((r) => r.ok);
const unreachable = results.filter((r) => !r.ok);

const reasonCount = {};
for (const r of unreachable) reasonCount[r.reason] = (reasonCount[r.reason] || 0) + 1;

fs.writeFileSync(
  OUT,
  `${JSON.stringify(
    {
      probedAt: new Date().toISOString(),
      timeoutMs: TIMEOUT_MS,
      reachable,
      unreachable,
    },
    null,
    2
  )}\n`,
  'utf8'
);

console.log(`\n可直连: ${reachable.length} / ${results.length}`);
console.log(`不可达: ${unreachable.length}`);
console.log('不可达原因分布:');
Object.entries(reasonCount)
  .sort((a, b) => b[1] - a[1])
  .forEach(([k, v]) => console.log(`  ${String(k).padEnd(18)} ${v}`));

if (reachable.length) {
  console.log('\n可直连的源（按首次字节数降序）:');
  reachable
    .slice()
    .sort((a, b) => b.bytes - a.bytes)
    .forEach((r) => {
      console.log(`  ✓ ${r.id.padEnd(26)} ${String(Math.round(r.bytes / 1024)).padStart(5)} KB  ${r.ms}ms  ${r.url}`);
    });
}

console.log(`\n已写入 ${OUT}`);