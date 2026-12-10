const {
  getStoredKeywordRules,
  saveKeywordRules,
  encodeSyncCode,
  decodeSyncCode,
} = require('../../utils/syncBackup');
const auth = require('../../utils/auth');

Page({
  data: {
    isLoggedIn: false,
    user: null,
    avatarFallback: '微',
    claimedItems: [],
    bookmarkedItems: [],
    savedYuan: 0,
    totalStepsDone: 0,
    keywordRuleCount: 0,
    exportedCode: '',
    importInput: '',
    importError: '',
  },

  onShow() {
    this.syncAuthState();
    this.refreshLedger();
    this.verifySession();
  },

  refreshLedger() {
    const app = getApp();
    const allItems = app.globalData.itemsCache || [];
    const claimedIds = wx.getStorageSync('shibei_claimed_ids') || [];
    const stepsMap = wx.getStorageSync('shibei_steps_map') || {};
    const bookmarkedIds = wx.getStorageSync('shibei_bookmarked_ids') || [];
    const keywordRules = getStoredKeywordRules();

    const claimedItems = allItems.filter((item) => claimedIds.includes(item.id));
    const bookmarkedItems = allItems.filter((item) => bookmarkedIds.includes(item.id));
    const savedYuan = claimedItems.reduce((sum, item) => sum + (item.estimatedYuan || 0), 0);
    const totalStepsDone = Object.values(stepsMap).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
      0
    );

    this.setData({
      claimedItems,
      bookmarkedItems,
      savedYuan,
      totalStepsDone,
      keywordRuleCount: keywordRules.subscribe.length + keywordRules.block.length,
    });
  },

  onExportSyncCode() {
    const payload = {
      v: 1,
      exportedAt: new Date().toISOString(),
      claimedIds: wx.getStorageSync('shibei_claimed_ids') || [],
      bookmarkedIds: wx.getStorageSync('shibei_bookmarked_ids') || [],
      completedSteps: wx.getStorageSync('shibei_steps_map') || {},
      keywordRules: getStoredKeywordRules(),
      disabledSourceIds: wx.getStorageSync('shibei_disabled_sources') || [],
      enabledPushRuleIds: [],
    };
    const code = encodeSyncCode(payload);
    this.setData({ exportedCode: code });
    wx.setClipboardData({
      data: code,
      success: () => {
        wx.showToast({ title: '同步口令已复制', icon: 'success' });
      },
    });
  },

  onImportInput(e) {
    this.setData({ importInput: e.detail.value, importError: '' });
  },

  onRestoreSyncCode() {
    try {
      const payload = decodeSyncCode(this.data.importInput);
      wx.setStorageSync('shibei_claimed_ids', payload.claimedIds);
      wx.setStorageSync('shibei_bookmarked_ids', payload.bookmarkedIds);
      wx.setStorageSync('shibei_steps_map', payload.completedSteps);
      wx.setStorageSync('shibei_disabled_sources', payload.disabledSourceIds);
      saveKeywordRules(payload.keywordRules);
      this.setData({ importInput: '', importError: '' });
      this.refreshLedger();
      wx.showToast({ title: '跨端配置已恢复', icon: 'success' });
    } catch (err) {
      this.setData({ importError: err.message || '同步口令无效' });
    }
  },

  /* ---------------- 微信登录 ---------------- */

  /** 用本地缓存立即恢复登录态，避免每次进来都闪一下"未登录" */
  syncAuthState() {
    const user = auth.getUser();
    this.setData({
      isLoggedIn: auth.isLoggedIn(),
      user: user || null,
      avatarFallback: (user && user.nickname ? user.nickname[0] : '微'),
    });
  },

  /** 后台校验 token 是否仍有效；过期则清理 */
  verifySession() {
    if (!auth.isLoggedIn()) return;
    auth
      .fetchMe()
      .then((user) => {
        if (user) {
          this.setData({
            isLoggedIn: true,
            user,
            avatarFallback: user.nickname ? user.nickname[0] : '微',
          });
        }
      })
      .catch(() => {
        this.setData({ isLoggedIn: false, user: null });
      });
  },

  onLogin() {
    if (this._loggingIn) return;
    this._loggingIn = true;
    wx.showLoading({ title: '登录中', mask: true });

    auth
      .login()
      .then(() =>
        // 登录后把本地领取/收藏并集同步到服务端，再写回本地
        auth.syncAfterLogin().catch(() => null)
      )
      .then(() => {
        const user = auth.getUser();
        this.setData({
          isLoggedIn: true,
          user,
          avatarFallback: user && user.nickname ? user.nickname[0] : '微',
        });
        this.refreshLedger();
        wx.showToast({ title: '登录成功', icon: 'success' });
      })
      .catch((error) => {
        wx.showToast({ title: error.message || '登录失败', icon: 'none' });
      })
      .then(() => {
        this._loggingIn = false;
        wx.hideLoading();
      });
  },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后本机记录仍保留，但不再同步到其他设备。',
      success: (res) => {
        if (!res.confirm) return;
        auth.logout().then(() => {
          this.setData({ isLoggedIn: false, user: null });
          wx.showToast({ title: '已退出', icon: 'none' });
        });
      },
    });
  },

  onChooseAvatar(e) {
    const url = e && e.detail && e.detail.avatarUrl;
    if (!url) return;
    const user = this.data.user || {};
    this.setData({ user: Object.assign({}, user, { avatarUrl: url }) });
    auth
      .updateProfile({ avatarUrl: url })
      .then((next) => {
        if (next) this.setData({ user: next });
      })
      .catch(() => {
        wx.showToast({ title: '头像保存失败', icon: 'none' });
      });
  },

  onNicknameBlur(e) {
    const value = ((e && e.detail && e.detail.value) || '').trim().slice(0, 24);
    const current = this.data.user || {};
    if (!value || value === current.nickname) return;

    this.setData({
      user: Object.assign({}, current, { nickname: value }),
      avatarFallback: value[0],
    });
    auth
      .updateProfile({ nickname: value })
      .then((next) => {
        if (next) this.setData({ user: next });
      })
      .catch(() => {
        wx.showToast({ title: '昵称保存失败', icon: 'none' });
      });
  },

  onOpenDetail(e) {
    wx.navigateTo({ url: `/pages/detail/index?id=${encodeURIComponent(e.currentTarget.dataset.id)}` });
  },
});




