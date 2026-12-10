const { CATEGORY_LABELS, fetchRadarFeed } = require('../../utils/api');

Page({
  data: {
    levels: ['全部', '入门', '进阶', '长期'],
    selectedLevel: '全部',
    allItems: [],
    guides: [],
  },

  onShow() {
    const app = getApp();
    if (app.globalData.itemsCache && app.globalData.itemsCache.length > 0) {
      this.setData({ allItems: app.globalData.itemsCache }, () => this.refreshGuides());
    } else {
      fetchRadarFeed(false).then((res) => {
        this.setData({ allItems: res.items || [] }, () => this.refreshGuides());
      });
    }
  },

  refreshGuides() {
    const stepsMap = wx.getStorageSync('shibei_steps_map') || {};
    const list = this.data.allItems
      .filter((i) => this.data.selectedLevel === '全部' || i.difficulty === this.data.selectedLevel)
      .map((i) => ({
        ...i,
        categoryLabel: CATEGORY_LABELS[i.category] || i.category,
        doneCount: (stepsMap[i.id] || []).length,
      }));
    this.setData({ guides: list });
  },

  onShareAppMessage() {
    return {
      title: '拾贝雷达 · 分步实操教程库',
      path: '/pages/guides/index',
    };
  },

  onSelectLevel(e) {
    this.setData({ selectedLevel: e.currentTarget.dataset.level }, () => this.refreshGuides());
  },

  onOpenDetail(e) {
    wx.navigateTo({ url: `/pages/detail/index?id=${encodeURIComponent(e.currentTarget.dataset.id)}` });
  },
});

