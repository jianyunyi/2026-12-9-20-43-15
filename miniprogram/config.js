/**
 * 后端地址配置
 *
 * 为什么要分环境：开发者工具里可以连本机 http，但真机与正式版必须是
 * 已在微信后台「开发 → 开发设置 → 服务器域名」登记的 HTTPS 域名，
 * 否则 wx.request 会直接失败。写死一个地址会导致「本地能跑、真机连不上」。
 *
 * 上线前必做：
 *   1. 把 release / trial 的值改成你自己的 HTTPS 域名
 *   2. 微信公众平台 → 开发管理 → 服务器域名 → request 合法域名 加入同一域名
 *   3. 未改前 isPlaceholder() 会命中，启动时会弹出明确提示，不会静默降级
 */

const PLACEHOLDER_HOST = 'your-shibei-radar-server.example.com';

const API_BASE_BY_ENV = {
  // 开发者工具 / 真机调试
  develop: 'http://127.0.0.1:3100',
  // 体验版
  trial: `https://${PLACEHOLDER_HOST}`,
  // 正式版
  release: `https://${PLACEHOLDER_HOST}`,
};

function resolveEnvVersion() {
  try {
    const info = wx.getAccountInfoSync();
    return (info && info.miniProgram && info.miniProgram.envVersion) || 'develop';
  } catch (e) {
    return 'develop';
  }
}

function resolveApiBase() {
  const env = resolveEnvVersion();
  return (API_BASE_BY_ENV[env] || API_BASE_BY_ENV.release).replace(/\/+$/, '');
}

function isPlaceholder(base) {
  return !base || base.indexOf(PLACEHOLDER_HOST) !== -1;
}

module.exports = {
  resolveApiBase,
  resolveEnvVersion,
  isPlaceholder,
  PLACEHOLDER_HOST,
};