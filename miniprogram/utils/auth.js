/**
 * 微信登录与用户数据同步
 *
 * 登录链路：wx.login() 拿 code → POST /api/auth/wechat-login
 *          → 服务端用 AppSecret 换 openid → 返回本服务签发的 token
 *          → token 存本地，后续请求带 Authorization: Bearer <token>
 *
 * 设计要点：
 * - 客户端始终拿不到 openid，只有服务端返回的短 userId，泄露也无法冒充
 * - token 失效（401）时自动清理本地登录态，避免界面显示"已登录"却处处报错
 * - 同步采用并集合并：换设备登录不会覆盖掉另一台上已领/已收藏的记录
 */

const TOKEN_KEY = 'shibei_auth_token';
const USER_KEY = 'shibei_auth_user';

function apiBase() {
  const app = getApp();
  return (app && app.globalData && app.globalData.apiBaseUrl) || '';
}

function getToken() {
  try {
    return wx.getStorageSync(TOKEN_KEY) || '';
  } catch (e) {
    return '';
  }
}

function getUser() {
  try {
    return wx.getStorageSync(USER_KEY) || null;
  } catch (e) {
    return null;
  }
}

function isLoggedIn() {
  return Boolean(getToken());
}

function saveAuth(token, user) {
  try {
    wx.setStorageSync(TOKEN_KEY, token || '');
    wx.setStorageSync(USER_KEY, user || null);
  } catch (e) {
    // 存储失败不阻塞主流程
  }
}

function clearAuth() {
  try {
    wx.removeStorageSync(TOKEN_KEY);
    wx.removeStorageSync(USER_KEY);
  } catch (e) {
    // ignore
  }
}

/** 统一的带鉴权请求；401 时自动登出 */
function authedRequest(options) {
  const token = getToken();
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${apiBase()}${options.path}`,
      method: options.method || 'GET',
      data: options.data,
      timeout: 10000,
      header: token ? { Authorization: `Bearer ${token}` } : {},
      success(res) {
        if (res.statusCode === 401) {
          clearAuth();
          reject(Object.assign(new Error('登录已过期'), { code: 'UNAUTHORIZED' }));
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data || {});
          return;
        }
        reject(new Error((res.data && res.data.error) || `请求失败(${res.statusCode})`));
      },
      fail() {
        reject(new Error('网络异常，请稍后重试'));
      },
    });
  });
}

/** 微信登录；profile 可选（昵称、头像） */
function login(profile) {
  return new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (!res || !res.code) {
          reject(new Error('未能获取微信登录凭证'));
          return;
        }
        wx.request({
          url: `${apiBase()}/api/auth/wechat-login`,
          method: 'POST',
          data: Object.assign({ code: res.code }, profile || {}),
          timeout: 10000,
          success(r) {
            if (r.statusCode === 200 && r.data && r.data.token) {
              saveAuth(r.data.token, r.data.user);
              resolve(r.data.user || {});
              return;
            }
            const msg = (r.data && r.data.error) || '登录失败，请稍后重试';
            reject(new Error(msg));
          },
          fail() {
            reject(new Error('网络异常，请稍后重试'));
          },
        });
      },
      fail() {
        reject(new Error('微信登录初始化失败'));
      },
    });
  });
}

/** 校验本地 token 是否仍有效 */
function fetchMe() {
  return authedRequest({ path: '/api/auth/me' }).then((data) => {
    if (data && data.user) saveAuth(getToken(), data.user);
    return data.user || null;
  });
}

function updateProfile(patch) {
  return authedRequest({ path: '/api/auth/profile', method: 'PUT', data: patch }).then((data) => {
    if (data && data.user) saveAuth(getToken(), data.user);
    return data.user || null;
  });
}

function logout() {
  const token = getToken();
  clearAuth();
  if (!token) return Promise.resolve();
  return new Promise((resolve) => {
    wx.request({
      url: `${apiBase()}/api/auth/logout`,
      method: 'POST',
      header: { Authorization: `Bearer ${token}` },
      timeout: 6000,
      complete() {
        resolve();
      },
    });
  });
}

/** 上报本地状态，服务端做并集合并后返回权威数据 */
function pushState(localState) {
  return authedRequest({ path: '/api/user/state', method: 'PUT', data: localState || {} }).then(
    (data) => (data && data.state) || null
  );
}

function pullState() {
  return authedRequest({ path: '/api/user/state' }).then((data) => (data && data.state) || null);
}

/** 从本地存储读出待同步的三类数据 */
function readLocalState() {
  const claimedIds = wx.getStorageSync('shibei_claimed_ids') || [];
  const bookmarkedIds = wx.getStorageSync('shibei_bookmarked_ids') || [];
  const steps = wx.getStorageSync('shibei_steps_map') || {};
  return { claimedIds, bookmarkedIds, steps };
}

/**
 * 登录后双向同步：先把本地推上去（并集），再把合并结果写回本地。
 * 这样换设备登录不会丢数据，也不会覆盖另一台设备的记录。
 */
function syncAfterLogin() {
  const local = readLocalState();
  return pushState(local).then((remote) => {
    if (!remote) return null;
    const mergeList = (a, b) => Array.from(new Set([...(a || []), ...(b || [])]));
    const nextClaimed = mergeList(local.claimedIds, remote.claimedIds);
    const nextBookmarked = mergeList(local.bookmarkedIds, remote.bookmarkedIds);

    const nextSteps = Object.assign({}, local.steps);
    Object.keys(remote.steps || {}).forEach((itemId) => {
      nextSteps[itemId] = Array.from(
        new Set([...(nextSteps[itemId] || []), ...(remote.steps[itemId] || [])])
      );
    });

    wx.setStorageSync('shibei_claimed_ids', nextClaimed);
    wx.setStorageSync('shibei_bookmarked_ids', nextBookmarked);
    wx.setStorageSync('shibei_steps_map', nextSteps);

    return { claimedIds: nextClaimed, bookmarkedIds: nextBookmarked, steps: nextSteps };
  });
}

module.exports = {
  getToken,
  getUser,
  isLoggedIn,
  login,
  logout,
  fetchMe,
  updateProfile,
  pushState,
  pullState,
  readLocalState,
  syncAfterLogin,
  clearAuth,
};