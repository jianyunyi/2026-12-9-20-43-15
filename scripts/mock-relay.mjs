/**
 * 本地模拟 Cloudflare Worker 的中转契约（仅用于联调验证）
 *
 * 它不模拟 Cloudflare 的出口网络——只验证本地这条链路：
 * 配置读取 → 鉴权头 → 取回正文 → 解析 → 标记 via=relay。
 *
 * 用法: node scripts/mock-relay.mjs [port] [token]
 */

import http from 'node:http';

const port = Number(process.argv[2] || 3299);
const token = process.argv[3] || 'dev-token';

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Relay Mock</title>
<item>
  <title>[中转] LINUX DO · 福利羊毛 示例条目</title>
  <link>https://linux.do/t/relay-demo-1</link>
  <description><![CDATA[<p>这条来自中转链路，用于验证回退逻辑</p>]]></description>
  <pubDate>Wed, 10 Dec 2025 09:00:00 GMT</pubDate>
</item>
<item>
  <title>[中转] 免费领取示例额度</title>
  <link>https://linux.do/t/relay-demo-2</link>
  <description>72 小时内有效</description>
  <pubDate>Tue, 09 Dec 2025 09:00:00 GMT</pubDate>
</item>
</channel></rss>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, hosts: 71 }));
    return;
  }

  if (url.pathname !== '/p') {
    res.writeHead(404);
    res.end('not found');
    return;
  }

  if ((req.headers.authorization || '') !== `Bearer ${token}`) {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'unauthorized' }));
    return;
  }

  res.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' });
  res.end(FEED);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`模拟中转已启动 http://127.0.0.1:${port}  token=${token}`);
});