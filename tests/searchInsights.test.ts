import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shibei-search-'));
process.env.SHIBEI_DATA_DIR = dataDir;

const mod = await import('../server/searchInsights.ts');
const {
  recordSearchQuery,
  getHotKeywords,
  getSearchStatsSize,
  flushSearchStats,
  reloadSearchStatsFromDisk,
  resetSearchStats,
} = mod;

after(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('searchInsights', () => {
  before(() => resetSearchStats());

  it('大小写归一化并保留首次写法', () => {
    resetSearchStats();
    recordSearchQuery('Epic');
    recordSearchQuery('EPIC');
    recordSearchQuery('epic');
    const hot = getHotKeywords();
    assert.equal(hot.length, 1);
    assert.equal(hot[0].query, 'Epic');
    assert.equal(hot[0].count, 3);
  });

  it('按次数降序排序', () => {
    resetSearchStats();
    recordSearchQuery('a');
    recordSearchQuery('b');
    recordSearchQuery('b');
    recordSearchQuery('c');
    recordSearchQuery('c');
    recordSearchQuery('c');
    assert.deepEqual(
      getHotKeywords().map((k) => k.query),
      ['c', 'b', 'a']
    );
  });

  it('拒绝空值与纯符号', () => {
    resetSearchStats();
    for (const bad of ['', '   ', '!!!', '···', '¥¥¥', null, undefined, 123, {}, []]) {
      assert.equal(recordSearchQuery(bad as unknown), false);
    }
    assert.equal(getSearchStatsSize(), 0);
  });

  it('折叠空白并截断超长词', () => {
    resetSearchStats();
    recordSearchQuery('  免费   域名  ');
    assert.equal(getHotKeywords()[0].query, '免费 域名');
    resetSearchStats();
    recordSearchQuery('x'.repeat(100));
    assert.equal(getHotKeywords()[0].query.length, 24);
  });

  it('容量上限 500 且淘汰最早写入的', () => {
    resetSearchStats();
    for (let i = 0; i < 520; i += 1) recordSearchQuery(`kw${i}`);
    assert.equal(getSearchStatsSize(), 500);
    assert.ok(getHotKeywords(20).every((k) => Number(k.query.slice(2)) >= 20));
  });

  it('limit 边界收敛', () => {
    resetSearchStats();
    for (let i = 0; i < 30; i += 1) recordSearchQuery(`t${i}`);
    assert.equal(getHotKeywords(0).length, 6);
    assert.equal(getHotKeywords(999).length, 20);
    assert.ok(getHotKeywords(-5).length >= 1);
  });

  it('落盘后可重新加载', () => {
    resetSearchStats();
    recordSearchQuery('PersistMe');
    recordSearchQuery('PersistMe');
    flushSearchStats();

    const file = path.join(dataDir, 'search-insights.json');
    assert.ok(fs.existsSync(file));
    const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(disk.length, 1);
    assert.equal(disk[0].key, 'persistme');

    reloadSearchStatsFromDisk();
    assert.equal(getHotKeywords()[0].query, 'PersistMe');
    assert.equal(getHotKeywords()[0].count, 2);
  });

  it('兼容不带 key 字段的旧格式并丢弃过期词条', () => {
    const now = Date.now();
    fs.writeFileSync(
      path.join(dataDir, 'search-insights.json'),
      JSON.stringify([
        { display: 'Legacy', count: 2, lastAt: now - 1000 },
        { display: 'Stale', count: 99, lastAt: now - 8 * 24 * 3600 * 1000 },
      ]),
      'utf8'
    );
    reloadSearchStatsFromDisk();
    assert.equal(getSearchStatsSize(), 1);
    assert.equal(getHotKeywords()[0].query, 'Legacy');
  });

  it('文件损坏时降级为空且不抛错', () => {
    fs.writeFileSync(path.join(dataDir, 'search-insights.json'), 'not-json', 'utf8');
    reloadSearchStatsFromDisk();
    assert.equal(getSearchStatsSize(), 0);
    assert.equal(recordSearchQuery('StillWorks'), true);
  });
});