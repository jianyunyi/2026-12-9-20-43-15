const {
  computePeriodStats,
  getClaimLog,
  syncClaimLog,
  getEstimatedCount,
  getEstimatedMeta,
  saveClaimLog,
} = require('../../utils/stats');

const RANGE_LABELS = {
  week: '本周',
  lastWeek: '上周',
  month: '本月',
};

Page({
  data: {
    range: 'week',
    rangeLabel: '',
    totalYuan: 0,
    totalYuanText: '0',
    count: 0,
    prevTotalYuan: 0,
    deltaText: '',
    goalText: '',
    goalPct: 0,
    daily: [],
    categories: [],
    sources: [],
    streakDays: 0,
    untimedCount: 0,
    estimatedCount: 0,
    isEmpty: true,
    avgText: '¥0',
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const app = getApp();
    const items = app.globalData.itemsCache || [];
    const claimedIds = wx.getStorageSync('shibei_claimed_ids') || [];

    // 升级迁移：老版本只有 id，没有时间戳
    syncClaimLog(claimedIds);

    const stats = computePeriodStats(items, getClaimLog(), this.data.range, Date.now(), getEstimatedCount());
    this.applyStats(stats);
  },

  applyStats(stats) {
    const maxYuan = Math.max.apply(
      null,
      stats.daily.map((d) => d.yuan).concat([1])
    );

    const daily = stats.daily.map((d) => ({
      key: d.key,
      label: d.label,
      yuan: d.yuan,
      yuanText: d.yuan > 0 ? d.yuan : '',
      isToday: d.isToday,
      count: d.count,
      pct: d.yuan > 0 ? Math.max(6, Math.round((d.yuan / maxYuan) * 100)) : 2,
    }));

    const categories = stats.categories.map((c) => ({
      ...c,
      barPct: Math.max(2, c.pct),
      yuanText: c.yuan.toLocaleString('en-US'),
    }));

    const sources = stats.sources.map((s) => ({
      ...s,
      yuanText: s.yuan.toLocaleString('en-US'),
    }));

    let deltaText = '';
    if (stats.deltaPct === null) {
      deltaText = stats.prevTotalYuan === 0 ? '上期无记录' : `上期 ¥${stats.prevTotalYuan}`;
    } else {
      deltaText = `${stats.deltaPct >= 0 ? '+' : ''}${stats.deltaPct}%`;
    }

    const goal = this.data.range === 'month' ? 5000 : 1800;
    const goalPct = Math.min(100, Math.round((stats.totalYuan / goal) * 100));

    this.setData({
      range: this.data.range,
      rangeLabel: stats.rangeLabel,
      totalYuan: stats.totalYuan,
      totalYuanText: stats.totalYuan.toLocaleString('en-US'),
      count: stats.count,
      prevTotalYuan: stats.prevTotalYuan,
      deltaText,
      deltaDown: stats.deltaPct !== null && stats.deltaPct < 0,
      goalText: `本${this.data.range === 'month' ? '月' : '周'}目标 ¥${goal.toLocaleString('en-US')}`,
      goalPct,
      avgText: `日均 ¥${Math.round(stats.totalYuan / 7)}`,
      daily,
      categories,
      sources,
      streakDays: stats.streakDays,
      untimedCount: stats.untimedCount,
      estimatedCount: stats.estimatedCount,
      isEmpty: stats.count === 0,
    });
  },

  onSelectRange(e) {
    const range = e.currentTarget.dataset.range;
    if (!range || range === this.data.range) return;
    this.setData({ range }, () => this.refresh());
  },

  onReestimate() {
    const self = this;
    wx.showModal({
      title: '重新估算历史',
      content: '将按领取顺序把历史记录重新摊到过去若干天。真实记录的时间戳会保留。',
      confirmText: '重新估算',
      success(res) {
        if (!res.confirm) return;
        const claimedIds = wx.getStorageSync('shibei_claimed_ids') || [];
        const meta = getEstimatedMeta();
        const log = getClaimLog();
        (meta.ids || []).forEach((id) => {
          delete log[id];
        });
        saveClaimLog(log);
        const r = syncClaimLog(claimedIds, Date.now());
        self.refresh();
        wx.showToast({
          title: r.added > 0 ? `已重新估算 ${r.added} 条` : '没有需要重新估算的历史',
          icon: 'none',
        });
      },
    });
  },

  onShareStats() {
    const { totalYuan, count, rangeLabel } = this.data;
    wx.setClipboardData({
      data: `【拾贝雷达 · ${rangeLabel}】本周期省下 ¥${totalYuan}，共领取 ${count} 项线索。`,
      success() {
        wx.showToast({ title: '战绩已复制', icon: 'none' });
      },
    });
  },

  onOpenToday() {
    wx.switchTab({ url: '/pages/today/index' });
  },
});


