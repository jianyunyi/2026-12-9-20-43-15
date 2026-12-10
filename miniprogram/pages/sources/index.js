const {
  SUGGESTED_SUBSCRIBE_KEYWORDS,
  SUGGESTED_BLOCK_KEYWORDS,
  getStoredKeywordRules,
  saveKeywordRules,
} = require('../../utils/syncBackup');

const DEFAULT_SOURCES = [
  { id: 'linux-do', name: 'Linux.do 羊毛与福利板块', group: '开发者社区', parserType: '社区聚合' },
  { id: 'epic-store', name: 'Epic Games 每周限免', group: '游戏与软件限免', parserType: 'API 直连' },
  { id: 'gamerpower', name: 'GamerPower & SteamDB', group: '游戏与软件限免', parserType: 'API 直连' },
  { id: 'v2ex-deals', name: 'V2EX 优惠信息 & 分享发现', group: '开发者社区', parserType: 'RSS 订阅' },
  { id: 'nodeseek', name: 'NodeSeek 优惠与免费云', group: '开发者社区', parserType: '结构化抓取' },
  { id: 'shareware', name: 'SharewareOnSale / AppRaven', group: '游戏与软件限免', parserType: 'RSS 订阅' },
  { id: 'github-releases', name: 'GitHub 开源平替与学生包', group: '开源与资讯 RSS', parserType: 'API 直连' },
];

Page({
  data: {
    subTab: 'channels',
    sources: [],
    enabledCount: 0,
    subscribeKeywords: [],
    blockKeywords: [],
    subInput: '',
    blockInput: '',
    suggestedSubscribe: [],
    suggestedBlock: [],
  },

  onShow() {
    const openKeywordsFlag = wx.getStorageSync('shibei_open_keywords_tab');
    if (openKeywordsFlag) {
      wx.removeStorageSync('shibei_open_keywords_tab');
      this.setData({ subTab: 'keywords' });
    }
    this.syncSources();
    this.syncKeywords();
  },

  onSwitchSubTab(e) {
    this.setData({ subTab: e.currentTarget.dataset.tab });
  },

  syncSources() {
    const disabled = wx.getStorageSync('shibei_disabled_sources') || [];
    const list = DEFAULT_SOURCES.map((s) => ({ ...s, enabled: !disabled.includes(s.id) }));
    this.setData({
      sources: list,
      enabledCount: list.filter((s) => s.enabled).length,
    });
  },

  syncKeywords() {
    const rules = getStoredKeywordRules();
    this.setData({
      subscribeKeywords: rules.subscribe,
      blockKeywords: rules.block,
      suggestedSubscribe: SUGGESTED_SUBSCRIBE_KEYWORDS.filter((k) => !rules.subscribe.includes(k)),
      suggestedBlock: SUGGESTED_BLOCK_KEYWORDS.filter((k) => !rules.block.includes(k)),
    });
  },

  onToggleSource(e) {
    const id = e.currentTarget.dataset.id;
    const checked = e.detail.value;
    const disabled = wx.getStorageSync('shibei_disabled_sources') || [];
    const next = checked
      ? disabled.filter((x) => x !== id)
      : disabled.includes(id)
        ? disabled
        : disabled.concat(id);
    wx.setStorageSync('shibei_disabled_sources', next);
    this.syncSources();
  },

  onSubInput(e) {
    this.setData({ subInput: e.detail.value });
  },

  onBlockInput(e) {
    this.setData({ blockInput: e.detail.value });
  },

  addKeyword(kind, rawKw) {
    const clean = String(rawKw || '').trim().slice(0, 24);
    if (!clean) return;
    const rules = getStoredKeywordRules();
    const list = rules[kind];
    if (list.some((k) => k.toLowerCase() === clean.toLowerCase())) {
      wx.showToast({ title: `「${clean}」已存在`, icon: 'none' });
      return;
    }
    if (list.length >= 20) {
      wx.showToast({ title: '最多支持 20 个关键词', icon: 'none' });
      return;
    }
    rules[kind] = list.concat(clean);
    saveKeywordRules(rules);
    this.syncKeywords();
    wx.showToast({
      title: kind === 'subscribe' ? `已订阅「${clean}」` : `已屏蔽「${clean}」`,
      icon: 'none',
    });
  },

  onSubmitSubscribe() {
    this.addKeyword('subscribe', this.data.subInput);
    this.setData({ subInput: '' });
  },

  onSubmitBlock() {
    this.addKeyword('block', this.data.blockInput);
    this.setData({ blockInput: '' });
  },

  onQuickAdd(e) {
    const { kind, kw } = e.currentTarget.dataset;
    this.addKeyword(kind, kw);
  },

  onRemoveKeyword(e) {
    const { kind, kw } = e.currentTarget.dataset;
    const rules = getStoredKeywordRules();
    rules[kind] = rules[kind].filter((k) => k !== kw);
    saveKeywordRules(rules);
    this.syncKeywords();
    wx.showToast({ title: `已移除「${kw}」`, icon: 'none' });
  },
});
