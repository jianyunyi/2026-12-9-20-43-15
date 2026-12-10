import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type { AddressInfo } from 'node:net';

import { fetchViaRelay, isRelayConfigured } from '../server/relayClient';
import { parseFeed } from '../server/rssCollector';

const FEED = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Mock</title>
<item>
  <title>免费领取 1TB 云存储</title>
  <link>https://example.com/a</link>
  <description><![CDATA[<p>面向开发者的免费额度</p>]]></description>
  <pubDate>Wed, 10 Dec 2025 08:00:00 GMT</pubDate>
</item>
<item>
  <title>限免游戏：某独立游戏</title>
  <link>https://example.com/b</link>
  <description>72 小时内领取</description>
  <pubDate>Tue, 09 Dec 2025 08:00:00 GMT</pubDate>
</item>
</channel></rss>`;

/** 模拟 Cloudflare Worker 的 /p?u= 契约：鉴权 + 原样返回上游正文 */
async function startMockRelay(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, hosts: 3 }));
      return;
    }

    if (url.pathname !== '/p') {
      res.writeHead(404);
      res.end('not found');
      return;
    }

    const auth = req.headers.authorization || '';
    if (auth !== 'Bearer test-token') {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }

    const target = url.searchParams.get('u') || '';
    if (target.includes('forbidden')) {
      res.writeHead(403, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'host_not_allowed' }));
      return;
    }

    res.writeHead(200, { 'content-type': 'application/rss+xml' });
    res.end(FEED);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('中转：未配置时不当作可用', async () => {
  const originalUrl = process.env.RELAY_URL;
  const originalToken = process.env.RELAY_TOKEN;
  delete process.env.RELAY_URL;
  delete process.env.RELAY_TOKEN;

  assert.equal(isRelayConfigured(), false);
  await assert.rejects(() => fetchViaRelay('https://example.com/feed'), /RELAY_NOT_CONFIGURED/);

  process.env.RELAY_URL = originalUrl;
  process.env.RELAY_TOKEN = originalToken;
});

test('中转：能取回上游正文并解析出条目', async () => {
  const relay = await startMockRelay();
  const originalUrl = process.env.RELAY_URL;
  const originalToken = process.env.RELAY_TOKEN;

  process.env.RELAY_URL = relay.url;
  process.env.RELAY_TOKEN = 'test-token';

  try {
    assert.equal(isRelayConfigured(), true);

    const body = await fetchViaRelay('https://example.com/feed.xml');
    assert.match(body, /<rss/);

    const items = parseFeed(body, { id: 'mock-source', name: '模拟源' });
    assert.equal(items.length, 2);
    assert.equal(items[0].title, '免费领取 1TB 云存储');
    assert.equal(items[0].link, 'https://example.com/a');
    assert.equal(items[0].sourceId, 'mock-source');
    assert.match(items[0].summary, /面向开发者的免费额度/);
    assert.ok(!items[0].summary.includes('<'), 'CDATA 里的 HTML 必须被剥掉');
    assert.ok(items[0].publishedAt > 0);
  } finally {
    process.env.RELAY_URL = originalUrl;
    process.env.RELAY_TOKEN = originalToken;
    await relay.close();
  }
});

test('中转：token 不对返回 401 且翻译成明确错误', async () => {
  const relay = await startMockRelay();
  const originalUrl = process.env.RELAY_URL;
  const originalToken = process.env.RELAY_TOKEN;

  process.env.RELAY_URL = relay.url;
  process.env.RELAY_TOKEN = 'wrong-token';

  try {
    await assert.rejects(() => fetchViaRelay('https://example.com/feed.xml'), /RELAY_UNAUTHORIZED/);
  } finally {
    process.env.RELAY_URL = originalUrl;
    process.env.RELAY_TOKEN = originalToken;
    await relay.close();
  }
});

test('中转：白名单拒绝返回明确错误', async () => {
  const relay = await startMockRelay();
  const originalUrl = process.env.RELAY_URL;
  const originalToken = process.env.RELAY_TOKEN;

  process.env.RELAY_URL = relay.url;
  process.env.RELAY_TOKEN = 'test-token';

  try {
    await assert.rejects(() => fetchViaRelay('https://forbidden.example/x'), /RELAY_HOST_NOT_ALLOWED/);
  } finally {
    process.env.RELAY_URL = originalUrl;
    process.env.RELAY_TOKEN = originalToken;
    await relay.close();
  }
});

test('RSS 解析：缺 link 或 title 的条目被丢弃', () => {
  const xml = `<rss><channel>
    <item><title>有标题没链接</title></item>
    <item><link>https://example.com/no-title</link></item>
    <item><title>正常条目</title><link>https://example.com/ok</link></item>
  </channel></rss>`;

  const items = parseFeed(xml, { id: 's', name: 'S' });
  assert.equal(items.length, 1);
  assert.equal(items[0].link, 'https://example.com/ok');
});

test('RSS 解析：Atom 的 <link href> 也能取到', () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Atom 条目</title>
      <link href="https://example.com/atom-item"/>
      <updated>2025-12-10T08:00:00Z</updated>
    </entry>
  </feed>`;

  const items = parseFeed(xml, { id: 'atom', name: 'Atom' });
  assert.equal(items.length, 1);
  assert.equal(items[0].link, 'https://example.com/atom-item');
});