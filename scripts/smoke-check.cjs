const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const results = [];
const pendingChecks = [];

function check(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === 'function') {
      pendingChecks.push(
        result
          .then(() => results.push({ name, status: 'PASS' }))
          .catch((error) => results.push({ name, status: 'FAIL', detail: error.message }))
      );
    } else {
      results.push({ name, status: 'PASS' });
    }
  } catch (error) {
    results.push({ name, status: 'FAIL', detail: error.message });
  }
}

function loadCommonJs(relativePath, overrides = {}) {
  const module = { exports: {} };
  const context = {
    module,
    exports: module.exports,
    console,
    ...overrides,
  };
  vm.runInNewContext(read(relativePath), context, { filename: relativePath });
  return module.exports;
}

check('Package scripts expose dev, build, start and smoke checks', () => {
  const packageJson = JSON.parse(read('package.json'));
  assert.equal(packageJson.scripts.dev, 'tsx server.ts');
  assert.equal(packageJson.scripts.build, 'vite build');
  assert.equal(packageJson.scripts.start, 'tsx server.ts');
  assert.equal(packageJson.scripts['check:smoke'], 'node scripts/smoke-check.cjs');
});

check('Server honors preview host and port environment variables', () => {
  const serverSource = read('server.ts');
  assert.match(serverSource, /process\.env\.HOST/);
  assert.match(serverSource, /process\.env\.PORT/);
  assert.match(serverSource, /app\.listen\(port, host/);
});

check('Application JSON configuration files parse', () => {
  const files = [
    'package.json',
    'tsconfig.json',
    'metadata.json',
    'ohmygame.json',
    'miniprogram/app.json',
    'miniprogram/project.config.json',
    'miniprogram/sitemap.json',
  ];
  for (const entry of fs.readdirSync(path.join(root, 'miniprogram/pages'), { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(`miniprogram/pages/${entry.name}/index.json`);
  }
  assert.equal(files.length, 7 + fs.readdirSync(path.join(root, 'miniprogram/pages'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).length);
  files.forEach((file) => JSON.parse(read(file).replace(/^\uFEFF/, '')));
});

check('Native mini-program JavaScript files pass syntax checks', () => {
  const files = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (entry.isFile() && entry.name.endsWith('.js')) files.push(fullPath);
    }
  };
  walk(path.join(root, 'miniprogram'));
  assert.ok(files.length >= 8);
  for (const file of files) {
    const result = cp.spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(result.status, 0, `${file}: ${result.stderr}`);
  }
});

check('Web and native sync code round-trip Unicode payloads', () => {
  const nativeSync = loadCommonJs('miniprogram/utils/syncBackup.js', {
    wx: { getStorageSync: () => null, setStorageSync: () => {} },
  });
  const payload = {
    v: 1,
    exportedAt: '2026-12-09T00:00:00.000Z',
    claimedIds: ['epic-test'],
    bookmarkedIds: ['ai-test'],
    completedSteps: { 'ai-test': ['s1', 's2'] },
    keywordRules: { subscribe: ['中文', 'Epic', '🧭'], block: ['抽奖'] },
    disabledSourceIds: ['test-source'],
    enabledPushRuleIds: ['rule-morning-digest'],
  };
  const encoded = nativeSync.encodeSyncCode(payload);
  assert.match(encoded, /^SHIBEI1:/);
  assert.equal(JSON.stringify(nativeSync.decodeSyncCode(encoded)), JSON.stringify(payload));
});

check('Missing detail IDs stay in an explicit missing state', async () => {
  let definition;
  const api = {
    CATEGORY_LABELS: {},
    OBTAIN_LABELS: {},
    formatCountdown: () => null,
    computeFeedbackStats: () => ({ validCount: 0, expiredCount: 0, validPct: 100, isLikelyExpired: false }),
    fetchRadarFeed: () => Promise.resolve({ items: [{ id: 'unrelated-item' }] }),
    submitFeedbackVote: () => Promise.resolve(null),
    getDataOriginLabel: () => '示例内容',
  };
  vm.runInNewContext(read('miniprogram/pages/detail/index.js'), {
    Page: (page) => { definition = page; },
    require: () => api,
    getApp: () => ({ globalData: { itemsCache: [] } }),
    wx: {
      showShareMenu: () => {},
      onShareAppMessage: () => {},
      setNavigationBarTitle: () => {},
    },
    setInterval,
    clearInterval,
  });
  const page = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) { this.data = { ...this.data, ...patch }; },
  };
  definition.onLoad.call(page, { id: 'missing-item' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.data.itemMissing, true);
  assert.equal(page.data.item, null);
});

(async () => {
  await Promise.all(pendingChecks);
  const passed = results.filter((result) => result.status === 'PASS').length;
  process.stdout.write(`${passed}/${results.length} smoke checks passed\n`);
  for (const result of results) {
    process.stdout.write(`${result.status} ${result.name}${result.detail ? `: ${result.detail}` : ''}\n`);
  }
  if (results.some((result) => result.status === 'FAIL')) {
    process.exitCode = 1;
  }
})();
