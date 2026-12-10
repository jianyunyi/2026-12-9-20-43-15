const {
  CATEGORY_LABELS,
  OBTAIN_LABELS,
  getDataOriginLabel,
  formatCountdown,
  computeFeedbackStats,
  fetchRadarFeed,
} = require('../../utils/api');
const { getStoredKeywordRules, matchKeywordRules } = require('../../utils/syncBackup');

Page({
  data: {
    allItems: [],
    filteredItems: [],
    expiringItems: [],
    selectedCategory: 'all',
    directFreeOnly: false,
    subscribedOnly: false,
    hasSubscribeRules: false,
    blockedCount: 0,
    pinExpiringFirst: true,
    query: '',
    claimedCount: 0,
    displayClaimed: 0,
    displaySaved: 0,
    refreshing: false,
    totalCount: 0,
    savedYuan: 0,
    claimPct: 0,
    isOffline: false,
    backendConfigured: true,
    dataOriginLabel: '',
    searchFocus: false,
    searchHistory: [],
    hotKeywords: [],
    categories: [
      { id: 'all', label: '全部' },
      { id: 'ai', label: 'AI 额度' },
      { id: 'game', label: '限免游戏' },
      { id: 'cloud', label: '云服务' },
      { id: 'software', label: '软件授权' },
      { id: 'media', label: '影音会员' },
      { id: 'dev', label: '开发工具' },
      { id: 'vps', label: 'VPS 主机' },
    ],
  },

  onLoad() {
    wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
    this.setData({ searchHistory: this.readSearchHistory() });
    this.fetchHotKeywords();
    this.loadData(false);
  },

  onShareAppMessage() {
    const count = this.data.totalCount || 0;
    const saved = this.data.savedYuan || 0;
    return {
      title: count > 0 ? `拾贝雷达 · 今天 ${count} 条免费线索，已省 ¥${saved}` : '拾贝雷达 · 每日免费额度与限免速递',
      path: '/pages/today/index',
    };
  },

  onShareTimeline() {
    return { title: '拾贝雷达 · 每日免费额度与限免速递' };
  },

  onShow() {
    this.applyFilters();
    this.startCountdownTimer();
  },

  onHide() {
    this.stopCountdownTimer();
  },

  onUnload() {
    this.stopCountdownTimer();
  },

  startCountdownTimer() {
    this.stopCountdownTimer();
    this.countdownTimer = setInterval(() => this.applyFilters(), 1000);
  },

  stopCountdownTimer() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  },

  onPullDownRefresh() {
    this.loadData(true).finally(() => wx.stopPullDownRefresh());
  },

  /** 英雄卡主按钮：重新拉取实时数据 */
  onHeroRefresh() {
    if (this.data.refreshing) return;
    this.setData({ refreshing: true });
    this.loadData(true).finally(() => this.setData({ refreshing: false }));
  },

  loadData(forceRefresh) {
    return fetchRadarFeed(forceRefresh).then((res) => {
      this.setData(
        {
          allItems: res.items || [],
          isOffline: res.dataOrigin === 'fallback',
          backendConfigured: getApp().globalData.backendConfigured !== false,
          dataOriginLabel: getDataOriginLabel(res.dataOrigin),
        },
        () => this.applyFilters()
      );
    });
  },

  applyFilters() {
    const claimedIds = wx.getStorageSync('shibei_claimed_ids') || [];
    const disabledSources = wx.getStorageSync('shibei_disabled_sources') || [];
    const feedbackDeltas = wx.getStorageSync('shibei_feedback_deltas') || {};
    const keywordRules = getStoredKeywordRules();
    const hasSubscribeRules = keywordRules.subscribe.length > 0;
    const subscribedOnly = hasSubscribeRules ? this.data.subscribedOnly : false;
    const q = (this.data.query || '').trim().toLowerCase();

    let blockedCount = 0;
    const visible = [];

    this.data.allItems.forEach((item) => {
      if (disabledSources.includes(item.sourceId)) return;
      const { matchedSubscribe, matchedBlock } = matchKeywordRules(item, keywordRules);
      if (matchedBlock.length > 0) {
        blockedCount += 1;
        return;
      }
      const countdown = formatCountdown(item.expiresAt);
      const stats = computeFeedbackStats(item, feedbackDeltas[item.id]);
      const isDemoted = stats.isLikelyExpired || Boolean(countdown && countdown.isExpired);
      visible.push({
        ...item,
        categoryLabel: CATEGORY_LABELS[item.category] || item.category,
        obtainLabel: OBTAIN_LABELS[item.obtain] || item.obtain,
        dataOriginLabel: getDataOriginLabel(item.dataOrigin),
        isClaimed: claimedIds.includes(item.id),
        isDemoted,
        isUrgent: Boolean(countdown && countdown.isExpiringSoon) && !isDemoted,
        remainingMs: countdown ? countdown.remainingMs : Number.MAX_SAFE_INTEGER,
        countdownLabel: countdown ? countdown.shortLabel : '',
        validCount: stats.validCount,
        expiredCount: stats.expiredCount,
        matchedKeyword: matchedSubscribe[0] || '',
      });
    });

    const filtered = visible
      .filter((item) => {
        if (this.data.selectedCategory !== 'all' && item.category !== this.data.selectedCategory) {
          return false;
        }
        if (this.data.directFreeOnly && item.obtain !== 'free') {
          return false;
        }
        if (subscribedOnly && !item.matchedKeyword) {
          return false;
        }
        if (q && !`${item.title} ${item.summary} ${item.sourceName} ${item.categoryLabel} ${item.obtainLabel}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isDemoted !== b.isDemoted) return a.isDemoted ? 1 : -1;
        if (this.data.pinExpiringFirst) {
          if (a.isUrgent !== b.isUrgent) return a.isUrgent ? -1 : 1;
          if (a.isUrgent && b.isUrgent) return a.remainingMs - b.remainingMs;
        }
        const aSub = Boolean(a.matchedKeyword);
        const bSub = Boolean(b.matchedKeyword);
        if (aSub !== bSub) return aSub ? -1 : 1;
        return 0;
      });

    const expiringItems = visible
      .filter((i) => i.isUrgent)
      .sort((a, b) => a.remainingMs - b.remainingMs)
      .slice(0, 3);

    const claimedItems = visible.filter((i) => i.isClaimed);
    const savedYuan = claimedItems.reduce((sum, i) => sum + (i.estimatedYuan || 0), 0);

    this.setData({
      filteredItems: filtered,
      expiringItems,
      claimedCount: claimedItems.length,
      totalCount: visible.length,
      savedYuan,
      claimPct: visible.length > 0 ? Math.round((claimedItems.length / visible.length) * 100) : 0,
      blockedCount,
      hasSubscribeRules,
      subscribedOnly,
    }, () => this.rollStats());
  },

  /** HUD 数字滚动：从上次显示值缓动到目标值 */
  rollStats() {
    const toClaimed = this.data.claimedCount;
    const toSaved = this.data.savedYuan;
    const fromClaimed = typeof this._shownClaimed === 'number' ? this._shownClaimed : toClaimed;
    const fromSaved = typeof this._shownSaved === 'number' ? this._shownSaved : toSaved;

    this._shownClaimed = toClaimed;
    this._shownSaved = toSaved;

    if (fromClaimed === toClaimed && fromSaved === toSaved) {
      if (this.data.displayClaimed !== toClaimed || this.data.displaySaved !== toSaved) {
        this.setData({ displayClaimed: toClaimed, displaySaved: toSaved });
      }
      return;
    }

    const startedAt = Date.now();
    const duration = 700;
    const tick = () => {
      const p = Math.min(1, (Date.now() - startedAt) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      this.setData({
        displayClaimed: Math.round(fromClaimed + (toClaimed - fromClaimed) * e),
        displaySaved: Math.round(fromSaved + (toSaved - fromSaved) * e),
      });
      if (p < 1) setTimeout(tick, 16);
    };
    tick();
  },

  onSearchInput(e) {
    this.setData({ query: e.detail.value }, () => this.applyFilters());
  },

  /* ---------------- 搜索历史 / 热门 ---------------- */

  readSearchHistory() {
    const arr = wx.getStorageSync('shibei_search_history');
    return Array.isArray(arr) ? arr.slice(0, 8) : [];
  },

  writeSearchHistory(list) {
    try {
      wx.setStorageSync('shibei_search_history', list.slice(0, 8));
    } catch (e) {
      // 存储失败不阻塞搜索
    }
  },

  rememberKeyword(raw) {
    const clean = String(raw || '').trim().slice(0, 24);
    if (!clean) return;
    const list = this.readSearchHistory().filter(
      (k) => k.toLowerCase() !== clean.toLowerCase()
    );
    list.unshift(clean);
    this.writeSearchHistory(list);
    this.setData({ searchHistory: list.slice(0, 8) });
    this.reportSearchKeyword(clean);
  },

  /** 匿名上报关键词，失败静默，不影响搜索 */
  reportSearchKeyword(raw) {
    const clean = String(raw || '').trim().slice(0, 24);
    if (!clean) return;
    const app = getApp();
    wx.request({
      url: `${app.globalData.apiBaseUrl}/api/search/log`,
      method: 'POST',
      data: { query: clean },
      timeout: 4000,
      fail() {},
    });
  },

  /** 拉取服务端真实搜索热度，拿到就缓存在实例上 */
  fetchHotKeywords() {
    const app = getApp();
    wx.request({
      url: `${app.globalData.apiBaseUrl}/api/radar/hot-keywords?limit=6`,
      method: 'GET',
      timeout: 5000,
      success: (res) => {
        if (res.statusCode === 200 && res.data && Array.isArray(res.data.keywords)) {
          this._remoteHot = res.data.keywords
            .map((k) => (k && typeof k.query === 'string' ? k.query : ''))
            .filter(Boolean)
            .slice(0, 6);
        }
      },
      fail() {},
    });
  },

  /** 优先用真实搜索热度，没有数据时回落到内容热度 */
  composeHotKeywords() {
    const remote = this._remoteHot || [];
    if (remote.length > 0) return remote;
    return this.computeHotKeywords();
  },

  /** 热门词：从当前雷达数据里统计出现最多的来源与分类 */
  computeHotKeywords() {
    const items = this.data.allItems || [];
    const srcCount = {};
    const catCount = {};

    items.forEach((it) => {
      if (it.sourceName) srcCount[it.sourceName] = (srcCount[it.sourceName] || 0) + 1;
      if (it.category) catCount[it.category] = (catCount[it.category] || 0) + 1;
    });

    const topSources = Object.keys(srcCount)
      .sort((a, b) => srcCount[b] - srcCount[a])
      .slice(0, 4);

    const topCats = Object.keys(catCount)
      .sort((a, b) => catCount[b] - catCount[a])
      .slice(0, 3)
      .map((c) => CATEGORY_LABELS[c] || c);

    return topSources.concat(topCats).slice(0, 6);
  },

  onSearchFocus() {
    this.setData({ searchFocus: true, hotKeywords: this.composeHotKeywords() });
  },

  onSearchBlur() {
    // 延迟收起，避免点击热词/历史时面板先消失
    const self = this;
    setTimeout(() => {
      self.setData({ searchFocus: false });
    }, 180);
  },

  onConfirmSearch(e) {
    const kw = (e && e.detail && e.detail.value) || this.data.query;
    this.rememberKeyword(kw);
  },

  onPickKeyword(e) {
    const kw = e.currentTarget.dataset.kw;
    if (!kw) return;
    this.rememberKeyword(kw);
    this.setData({ query: kw, searchFocus: false }, () => this.applyFilters());
  },

  onRemoveHistory(e) {
    const kw = e.currentTarget.dataset.kw;
    const list = this.readSearchHistory().filter((k) => k !== kw);
    this.writeSearchHistory(list);
    this.setData({ searchHistory: list });
  },

  onClearHistory() {
    const self = this;
    wx.showModal({
      title: '清空搜索历史',
      content: '确定清空全部搜索记录？',
      success(res) {
        if (!res.confirm) return;
        self.writeSearchHistory([]);
        self.setData({ searchHistory: [] });
      },
    });
  },

  onClearSearch() {
    this.setData({ query: '' }, () => this.applyFilters());
  },

  onSelectCategory(e) {
    this.setData({ selectedCategory: e.currentTarget.dataset.id }, () => this.applyFilters());
  },

  onToggleDirectFree() {
    this.setData({ directFreeOnly: !this.data.directFreeOnly }, () => this.applyFilters());
  },

  onToggleSubscribedOnly() {
    this.setData({ subscribedOnly: !this.data.subscribedOnly }, () => this.applyFilters());
  },

  onTogglePinExpiring() {
    const next = !this.data.pinExpiringFirst;
    this.setData({ pinExpiringFirst: next }, () => this.applyFilters());
    wx.showToast({ title: next ? '已置顶临期羊毛' : '已切回综合排序', icon: 'none' });
  },

  onOpenKeywordRules() {
    wx.setStorageSync('shibei_open_keywords_tab', true);
    wx.switchTab({ url: '/pages/sources/index' });
  },

  onResetFilters() {
    this.setData(
      { selectedCategory: 'all', directFreeOnly: false, subscribedOnly: false, query: '' },
      () => this.applyFilters()
    );
  },

  onOpenDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/index?id=${encodeURIComponent(id)}` });
  },
});









