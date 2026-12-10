const { resolveApiBase, isPlaceholder, resolveEnvVersion } = require('./config');

App({
  globalData: {
    apiBaseUrl: resolveApiBase(),
    itemsCache: [],
    // 后端是否已正确配置；false 时页面应提示用户，而不是假装有数据
    backendConfigured: true,
  },

  onLaunch() {
    if (!wx.getStorageSync('shibei_claimed_ids')) {
      wx.setStorageSync('shibei_claimed_ids', []);
    }
    if (!wx.getStorageSync('shibei_bookmarked_ids')) {
      wx.setStorageSync('shibei_bookmarked_ids', []);
    }
    if (!wx.getStorageSync('shibei_steps_map')) {
      wx.setStorageSync('shibei_steps_map', {});
    }

    // 占位域名意味着后端地址没改，真机上一定连不上。
    // 与其让用户看到一堆「离线样例」还以为是真数据，不如直接说清楚。
    if (isPlaceholder(this.globalData.apiBaseUrl)) {
      this.globalData.backendConfigured = false;
      console.error(
        `[拾贝雷达] 后端地址仍是占位域名（${this.globalData.apiBaseUrl}），` +
          '请在 miniprogram/config.js 中填写真实 HTTPS 域名，并在微信后台配置 request 合法域名。'
      );
      wx.showModal({
        title: '后端未配置',
        content: '当前使用的是占位域名，真机上无法连接服务端，只能看到离线样例数据。',
        showCancel: false,
        confirmText: '我知道了',
      });
    } else {
      console.log(`[拾贝雷达] env=${resolveEnvVersion()} api=${this.globalData.apiBaseUrl}`);
    }
  },
});