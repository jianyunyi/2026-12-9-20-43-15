/**
 * 用已部署的 Worker 探测具体目标，区分「白名单拒绝」与「上游拦截」。
 *
 * 用法: node scripts/probe-relay.mjs
 * 读取 .env 里的 RELAY_URL / RELAY_TOKEN
 */

import fs from 'node:fs';

function loadEnv() {
  const env = {};
  if (!fs.existsSync('.env')) return env;
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const env = loadEnv();
const base = (env.RELAY_URL || process.env.RELAY_URL || '').replace(/\/+$/, '');
const token = env.RELAY_TOKEN || process.env.RELAY_TOKEN || '';

if (!base || !token) {
  console.error('缺少 RELAY_URL / RELAY_TOKEN');
  process.exit(1);
}

const targets = [
  ['LINUX DO 福利羊毛', 'https://linux.do/c/36/l/latest.json'],
  ['LINUX DO 资源荟萃', 'https://linux.do/c/14/l/latest.json'],
  ['V2EX 免费赠送', 'https://www.v2ex.com/api/topics/show.json?node_name=free'],
  ['Telegram 公开频道', 'https://t.me/s/linuxdo'],
  ['GitHub free-for-dev', 'https://api.github.com/repos/ripienaar/free-for-dev/contents/README.md'],
  ['NodeLoc（原本就能直连）', 'https://www.nodeloc.com/latest.rss'],
];

for (const [label, target] of targets) {
  const started = Date.now();
  try {
    const res = await fetch(`${base}/p?u=${encodeURIComponent(target)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30000),
    });

    const body = await res.text();
    const ms = Date.now() - started;
    const head = body.slice(0, 120).replace(/\s+/g, ' ').trim();

    let verdict = '';
    if (body.startsWith('{"error":"host_not_allowed"')) verdict = '← 我们的白名单没放行';
    else if (body.includes('Just a moment') || body.includes('cf-challenge')) verdict = '← 上游 Cloudflare 挑战';
    else if (res.status === 403) verdict = '← 上游 403';
    else if (res.ok) verdict = '← OK';

    console.log(`\n${label}`);
    console.log(`  ${res.status}  ${(body.length / 1024).toFixed(1)} KB  ${ms}ms  ${verdict}`);
    console.log(`  final-host: ${res.headers.get('x-relay-final-host') || '(无)'}`);
    console.log(`  ${head.slice(0, 110)}`);
  } catch (error) {
    console.log(`\n${label}`);
    console.log(`  失败: ${error.name} ${error.message}`);
  }
}