/**
 * 从源目录生成 Worker 的域名白名单
 *
 * Worker 里的 ALLOWED_HOSTS 必须和我们实际要抓的源一致，手抄迟早会漏。
 * 这里直接从 config/sources-catalog.json 派生去重后的 host 列表。
 *
 * 输出: worker/freebie-relay/allowlist.txt（每行一个 host）
 *      同时打印 wrangler.toml 可直接粘贴的一行
 */

import fs from 'node:fs';

const catalog = JSON.parse(fs.readFileSync('config/sources-catalog.json', 'utf8'));

const hosts = new Set();
for (const entry of catalog) {
  for (const raw of entry.urls || []) {
    try {
      hosts.add(new URL(raw).hostname.toLowerCase());
    } catch {
      /* 非法 URL 忽略 */
    }
  }
}

// 上游还会按 kind 拼固定入口，这里补上已知的几个
for (const extra of [
  'linux.do',
  'www.v2ex.com',
  'api.github.com',
  't.me',
  'api.telegram.org',
  'epicgames.com',
  'store.epicgames.com',
  'www.gamerpower.com',
  'gamerpower.com',
]) {
  hosts.add(extra);
}

const list = Array.from(hosts).sort();

fs.mkdirSync('worker/freebie-relay', { recursive: true });
fs.writeFileSync('worker/freebie-relay/allowlist.txt', `${list.join('\n')}\n`, 'utf8');

console.log(`域名白名单: ${list.length} 个`);
console.log('\n写入 worker/freebie-relay/allowlist.txt');
console.log('\nwrangler.toml 用这一行（已按逗号拼接）：\n');
console.log(`ALLOWED_HOSTS = "${list.join(',')}"`);