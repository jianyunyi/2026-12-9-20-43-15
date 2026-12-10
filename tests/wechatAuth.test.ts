import assert from 'node:assert/strict';
import test from 'node:test';

// 关掉落盘，测试不污染 data/ 目录。必须在 import 之前设置。
process.env.SHIBEI_DATA_PERSIST = '0';

const auth = await import('../server/wechatAuth');

test('publicUserId 不泄露 openid 且稳定', () => {
  const openid = 'oABCDEFG1234567890';
  const id = auth.publicUserId(openid);
  assert.equal(id.length, 10);
  assert.notEqual(id, openid);
  assert.ok(!id.includes(openid.slice(0, 6)));
  assert.equal(auth.publicUserId(openid), id, '同一 openid 必须得到同一 id');
  assert.notEqual(auth.publicUserId('other-openid'), id);
});

test('创建会话后可解析，登出后失效', () => {
  const { token, user } = auth.createSession('openid-session-test', { nickname: '阿贝' });
  assert.equal(token.length, 32);
  assert.equal(user.nickname, '阿贝');

  const record = auth.resolveSession(token);
  assert.ok(record);
  assert.equal(record.openid, 'openid-session-test');

  auth.destroySession(token);
  assert.equal(auth.resolveSession(token), null);
});

test('无效或空 token 解析为 null', () => {
  assert.equal(auth.resolveSession(undefined), null);
  assert.equal(auth.resolveSession(''), null);
  assert.equal(auth.resolveSession('not-a-real-token'), null);
});

test('用户状态合并取并集，步骤按条目去重', () => {
  const openid = 'openid-merge-test';

  const first = auth.mergeUserState(openid, {
    claimedIds: ['a', 'b'],
    bookmarkedIds: ['x'],
    steps: { item1: ['s1'] },
  });
  assert.deepEqual(first.claimedIds.sort(), ['a', 'b']);
  assert.deepEqual(first.steps.item1, ['s1']);

  const second = auth.mergeUserState(openid, {
    claimedIds: ['b', 'c'],
    steps: { item1: ['s1', 's2'], item2: ['s9'] },
  });
  assert.deepEqual(second.claimedIds.sort(), ['a', 'b', 'c'], '重复 id 不应产生副本');
  assert.deepEqual(second.bookmarkedIds, ['x'], '未传的字段保留原值');
  assert.deepEqual(second.steps.item1.sort(), ['s1', 's2']);
  assert.deepEqual(second.steps.item2, ['s9']);
  assert.ok(second.updatedAt > 0);
});

test('读取不存在的用户状态返回 null', () => {
  assert.equal(auth.readUserState('openid-never-seen'), null);
});

test('mock 登录在生产环境下强制失效', () => {
  const originalEnv = process.env.NODE_ENV;
  const originalMock = process.env.WECHAT_MOCK_LOGIN;

  process.env.WECHAT_MOCK_LOGIN = '1';
  process.env.NODE_ENV = 'development';
  assert.equal(auth.isMockLoginEnabled(), true);

  process.env.NODE_ENV = 'production';
  assert.equal(auth.isMockLoginEnabled(), false, '生产环境必须忽略 mock 开关');

  process.env.WECHAT_MOCK_LOGIN = '0';
  process.env.NODE_ENV = 'development';
  assert.equal(auth.isMockLoginEnabled(), false);

  process.env.NODE_ENV = originalEnv;
  process.env.WECHAT_MOCK_LOGIN = originalMock;
});

test('未配置 AppSecret 且未开 mock 时给出可读错误', async () => {
  const originalAppId = process.env.WECHAT_APPID;
  const originalSecret = process.env.WECHAT_SECRET;
  const originalMock = process.env.WECHAT_MOCK_LOGIN;
  const originalEnv = process.env.NODE_ENV;

  process.env.WECHAT_MOCK_LOGIN = '0';
  process.env.NODE_ENV = 'development';
  delete process.env.WECHAT_APPID;
  delete process.env.WECHAT_SECRET;

  await assert.rejects(() => auth.exchangeCodeForOpenid('any-code'), /WECHAT_NOT_CONFIGURED/);

  const mapped = auth.authErrorToMessage('WECHAT_NOT_CONFIGURED');
  assert.equal(mapped.status, 503);
  assert.match(mapped.message, /AppID/);

  process.env.WECHAT_APPID = originalAppId;
  process.env.WECHAT_SECRET = originalSecret;
  process.env.WECHAT_MOCK_LOGIN = originalMock;
  process.env.NODE_ENV = originalEnv;
});

test('空 code 直接拒绝，不发起上游请求', async () => {
  await assert.rejects(() => auth.exchangeCodeForOpenid(''), /INVALID_CODE/);
  await assert.rejects(() => auth.exchangeCodeForOpenid('x'.repeat(300)), /INVALID_CODE/);
});

test('错误码映射到合适的 HTTP 状态', () => {
  assert.equal(auth.authErrorToMessage('INVALID_CODE').status, 400);
  assert.equal(auth.authErrorToMessage('TOO_FREQUENT').status, 429);
  assert.equal(auth.authErrorToMessage('WECHAT_UPSTREAM_ERROR').status, 502);
  assert.equal(auth.authErrorToMessage('SOMETHING_ELSE').status, 500);
});