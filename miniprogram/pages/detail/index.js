const {
  CATEGORY_LABELS,
  OBTAIN_LABELS,
  getDataOriginLabel,
  formatCountdown,
  computeFeedbackStats,
  fetchRadarFeed,
  submitFeedbackVote,
} = require('../../utils/api');
const { recordClaim, removeClaim, syncClaimLog } = require('../../utils/stats');

Page({
  data: {
    item: null,
    itemLoading: true,
    itemMissing: false,
    requestedId: '',
    stepsWithState: [],
    doneCount: 0,
    stepPct: 0,
    allStepsDone: false,
    isClaimed: false,
    isBookmarked: false,
    showClaimNudge: false,
    nudgeDismissed: false,
    transferSheetOpen: false,
    userVote: null,
    countdownLabel: '',
    feedback: { validCount: 0, expiredCount: 0, validPct: 100, isLikelyExpired: false },
  },

  onLoad(options) {
    wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
    const id = decodeURIComponent(options.id || '');
    this.setData({ requestedId: id });
    if (!id) {
      this.showMissingItem();
      return;
    }

    const app = getApp();
    const cached = app.globalData.itemsCache || [];
    const found = cached.find((i) => i.id === id);
    if (found) {
      this.bindItem(found);
      return;
    }

    fetchRadarFeed(false)
      .then((res) => {
        const match = (res.items || []).find((i) => i.id === id);
        if (match) {
          this.bindItem(match);
        } else {
          this.showMissingItem();
        }
      })
      .catch(() => {
        this.showMissingItem();
      });
  },

  onShow() {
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
    this.countdownTimer = setInterval(() => {
      if (this.data.item) this.bindItem(this.data.item);
    }, 1000);
  },

  stopCountdownTimer() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  },

  showMissingItem() {
    this.setData({ item: null, itemLoading: false, itemMissing: true });
  },

  bindItem(raw) {
    const claimedIds = wx.getStorageSync('shibei_claimed_ids') || [];
    const stepsMap = wx.getStorageSync('shibei_steps_map') || {};
    const votesMap = wx.getStorageSync('shibei_feedback_votes') || {};
    const bookmarkedIds = wx.getStorageSync('shibei_bookmarked_ids') || [];
    const deltasMap = wx.getStorageSync('shibei_feedback_deltas') || {};
    const doneIds = stepsMap[raw.id] || [];

    const countdown = formatCountdown(raw.expiresAt);
    const feedback = computeFeedbackStats(raw, deltasMap[raw.id]);
    const isClaimed = claimedIds.includes(raw.id);
    const totalSteps = (raw.steps || []).length;
    const allStepsDone = totalSteps > 0 && doneIds.length >= totalSteps;
    const nudgeDismissed = allStepsDone ? this.data.nudgeDismissed : false;

    const item = {
      ...raw,
      categoryLabel: CATEGORY_LABELS[raw.category] || raw.category,
      obtainLabel: OBTAIN_LABELS[raw.obtain] || raw.obtain,
      dataOriginLabel: getDataOriginLabel(raw.dataOrigin),
    };

    const stepsWithState = (raw.steps || []).map((step, idx) => ({
      ...step,
      num: String(idx + 1).padStart(2, '0'),
      checked: doneIds.includes(step.id),
    }));

    this.setData({
      item,
      itemLoading: false,
      itemMissing: false,
      stepsWithState,
      doneCount: doneIds.length,
      stepPct: totalSteps > 0 ? Math.round((doneIds.length / totalSteps) * 100) : 0,
      allStepsDone,
      isClaimed,
      isBookmarked: bookmarkedIds.includes(raw.id),
      nudgeDismissed,
      showClaimNudge: allStepsDone && !isClaimed && !nudgeDismissed,
      userVote: votesMap[raw.id] || null,
      countdownLabel: countdown && countdown.isExpiringSoon ? countdown.shortLabel : '',
      feedback,
    });
  },

  onBackToList() {
    wx.navigateBack({
      delta: 1,
      fail: () => wx.switchTab({ url: '/pages/today/index' }),
    });
  },

  onShareAppMessage() {
    const item = this.data.item;
    if (!item) {
      return { title: '拾贝雷达 · 每日免费额度与限免速递', path: '/pages/today/index' };
    }
    return {
      title: `${item.title}｜${item.valueLabel}`,
      path: `/pages/detail/index?id=${encodeURIComponent(item.id)}`,
      imageUrl: '',
    };
  },

  onShareTimeline() {
    const item = this.data.item;
    return {
      title: item ? `${item.title}｜${item.valueLabel}` : '拾贝雷达 · 每日免费额度与限免速递',
      query: item ? `id=${encodeURIComponent(item.id)}` : '',
    };
  },

  noop() {},

  onOpenTransferSheet() {
    if (!this.data.item) return;
    wx.setClipboardData({
      data: this.data.item.entryUrl,
      success: () => {
        wx.showToast({ title: '直达链接已复制', icon: 'none' });
      },
    });
    this.setData({ transferSheetOpen: true });
  },

  onCloseTransferSheet() {
    this.setData({ transferSheetOpen: false });
  },

  onCopyCommandCard() {
    if (!this.data.item) return;
    const item = this.data.item;
    const text = [
      `【拾贝雷达 · 每日羊毛】${item.title}`,
      `预估价值：${item.valueLabel} ｜ 时效：${item.expiryText}`,
      `直达入口：${item.entryUrl}`,
      '打开方式：复制上方链接到手机浏览器或发给「文件传输助手」打开',
    ].join('\n');
    wx.setClipboardData({
      data: text,
      success() {
        wx.showToast({ title: '口令卡片已复制', icon: 'none' });
      },
    });
  },

  onToggleAllSteps() {
    const item = this.data.item;
    if (!item) return;
    const stepsMap = wx.getStorageSync('shibei_steps_map') || {};
    const nextIds = this.data.allStepsDone ? [] : (item.steps || []).map((s) => s.id);
    stepsMap[item.id] = nextIds;
    wx.setStorageSync('shibei_steps_map', stepsMap);
    this.setData({ nudgeDismissed: false }, () => this.bindItem(item));
  },

  onDismissNudge() {
    this.setData({ nudgeDismissed: true, showClaimNudge: false });
  },

  onVote(e) {
    if (!this.data.item) return;
    const vote = e.currentTarget.dataset.vote;
    const id = this.data.item.id;
    const votesMap = wx.getStorageSync('shibei_feedback_votes') || {};
    const bookmarkedIds = wx.getStorageSync('shibei_bookmarked_ids') || [];
    const deltasMap = wx.getStorageSync('shibei_feedback_deltas') || {};
    const previousVote = votesMap[id] || null;
    const nextVote = previousVote === vote ? null : vote;

    if (nextVote) {
      votesMap[id] = nextVote;
    } else {
      delete votesMap[id];
    }
    wx.setStorageSync('shibei_feedback_votes', votesMap);

    const cur = deltasMap[id] || { validDelta: 0, expiredDelta: 0 };
    deltasMap[id] = {
      validDelta: Math.max(
        0,
        cur.validDelta - (previousVote === 'valid' ? 1 : 0) + (nextVote === 'valid' ? 1 : 0)
      ),
      expiredDelta: Math.max(
        0,
        cur.expiredDelta - (previousVote === 'expired' ? 1 : 0) + (nextVote === 'expired' ? 1 : 0)
      ),
    };
    wx.setStorageSync('shibei_feedback_deltas', deltasMap);
    this.bindItem(this.data.item);

    wx.showToast({
      title: !nextVote ? '已撤回反馈' : nextVote === 'valid' ? '已标记实测有效' : '已提交失效反馈',
      icon: 'none',
    });

    submitFeedbackVote(id, nextVote, previousVote).then((serverDelta) => {
      if (serverDelta) {
        const latest = wx.getStorageSync('shibei_feedback_deltas') || {};
        latest[id] = serverDelta;
        wx.setStorageSync('shibei_feedback_deltas', latest);
        this.bindItem(this.data.item);
      }
    });
  },

  onToggleBookmark() {
    const item = this.data.item;
    if (!item) return;
    const bookmarkedIds = wx.getStorageSync('shibei_bookmarked_ids') || [];
    const exists = bookmarkedIds.includes(item.id);
    const next = exists
      ? bookmarkedIds.filter((x) => x !== item.id)
      : bookmarkedIds.concat(item.id);
    wx.setStorageSync('shibei_bookmarked_ids', next);
    wx.showToast({ title: exists ? '已取消收藏' : '已收藏教程', icon: 'none' });
    this.bindItem(item);
  },

  onToggleStep(e) {
    const stepId = e.currentTarget.dataset.stepid;
    const item = this.data.item;
    if (!item) return;

    const stepsMap = wx.getStorageSync('shibei_steps_map') || {};
    const current = stepsMap[item.id] || [];
    const next = current.includes(stepId)
      ? current.filter((s) => s !== stepId)
      : current.concat(stepId);
    stepsMap[item.id] = next;
    wx.setStorageSync('shibei_steps_map', stepsMap);
    this.bindItem(item);
  },

  onCopyValue(e) {
    const { value, label } = e.currentTarget.dataset;
    wx.setClipboardData({
      data: value,
      success() {
        wx.showToast({ title: `${label || '参数'}已复制`, icon: 'none' });
      },
    });
  },

  onCopyEntry() {
    if (!this.data.item) return;
    wx.setClipboardData({
      data: this.data.item.entryUrl,
      success() {
        wx.showToast({ title: '官方入口已复制', icon: 'none' });
      },
    });
  },

  onToggleClaim() {
    if (!this.data.item) return;
    const id = this.data.item.id;
    const claimedIds = wx.getStorageSync('shibei_claimed_ids') || [];
    const exists = claimedIds.includes(id);
    const next = exists ? claimedIds.filter((x) => x !== id) : claimedIds.concat(id);
    wx.setStorageSync('shibei_claimed_ids', next);
    // 同步维护领取时间戳，供周期复盘统计使用
    if (exists) {
      removeClaim(id);
    } else {
      recordClaim(id);
    }
    wx.showToast({ title: exists ? '已取消领取标记' : '已计入羊毛账本', icon: 'none' });
    this.bindItem(this.data.item);
  },
});



