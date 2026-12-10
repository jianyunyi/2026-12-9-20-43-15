const CATEGORY_LABELS = {
  ai: 'AI 额度',
  vps: 'VPS 主机',
  game: '限免游戏',
  software: '软件授权',
  media: '影音会员',
  cloud: '云服务',
  dev: '开发工具',
};

const OBTAIN_LABELS = {
  free: '直接免费',
  conditional: '条件免费',
  trial: '限时试用',
  promo: '立减优惠',
  lottery: '社区抽奖',
};

function getDataOriginLabel(origin) {
  if (origin === 'live') return '实时抓取';
  if (origin === 'fallback') return '离线样例';
  return '示例内容';
}

const FALLBACK_ITEMS = [
  {
    id: 'ai-api-daily-credit',
    title: '硅基流动 / OpenRouter 免费推理额度组合配置指南',
    summary: '零绑卡领取 2000 万免费 Tokens，附一键导入 ChatBox 与 Cherry Studio 实操步骤。',
    kind: 'freebie',
    obtain: 'free',
    category: 'ai',
    sourceId: 'linux-do',
    sourceName: 'Linux.do',
    valueLabel: '价值 ¥140',
    estimatedYuan: 140,
    expiryText: '长期有效 · 每日刷新',
    difficulty: '入门',
    readMinutes: 3,
    dataOrigin: 'fallback',
    publishedAgo: '本地离线样例',
    verifiedCount: 0,
    expiredReports: 0,
    entryUrl: 'https://openrouter.ai/models?q=free',
    precautions: [
      '免费模型存在每分钟请求频率限制，建议日常对话使用。',
      '请妥善保存 API Key，切勿提交到公开代码仓库。',
    ],
    steps: [
      {
        id: 's1',
        title: '注册并进入控制台生成免费 Key',
        detail: '打开入口链接，登录即可解锁标注 :free 后缀的免费模型。',
        copyLabel: '复制筛选地址',
        copyValue: 'https://openrouter.ai/models?q=free',
      },
      {
        id: 's2',
        title: '填入 OpenAI 兼容接口地址',
        detail: '在本地客户端中选择 OpenAI 兼容协议，粘贴下方 Base URL。',
        copyLabel: '复制 Base URL',
        copyValue: 'https://openrouter.ai/api/v1',
      },
    ],
  },
];

function formatCountdown(expiresAt) {
  if (!expiresAt) return null;
  const target = Date.parse(expiresAt);
  if (isNaN(target)) return null;
  const diff = target - Date.now();
  if (diff <= 0) {
    return { isExpiringSoon: false, isExpired: true, remainingMs: 0, shortLabel: '已截止' };
  }
  const totalSec = Math.floor(diff / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
  return {
    isExpiringSoon: diff <= 24 * 60 * 60 * 1000,
    isExpired: false,
    remainingMs: diff,
    shortLabel: hours >= 24 ? `剩 ${Math.floor(hours / 24)} 天 ${hours % 24} 小时` : `剩 ${hours} 小时 ${pad(minutes)} 分`,
  };
}

function computeFeedbackStats(item, delta) {
  const validCount = Math.max(0, (item.verifiedCount || 0) + ((delta && delta.validDelta) || 0));
  const expiredCount = Math.max(0, (item.expiredReports || 0) + ((delta && delta.expiredDelta) || 0));
  const total = validCount + expiredCount;
  const expiredRatio = total > 0 ? expiredCount / total : 0;
  return {
    validCount,
    expiredCount,
    validPct: total > 0 ? Math.round((validCount / total) * 100) : 100,
    isLikelyExpired: expiredCount >= 3 && expiredRatio >= 0.3,
  };
}

function fetchRadarFeed(forceRefresh) {
  const app = getApp();
  const base = app.globalData.apiBaseUrl;

  // 每条线索都要带上自己的数据来源，否则列表里无法区分实时 / 离线
  const withOrigin = (items, origin) =>
    (items || []).map((it) => ({ ...it, dataOrigin: it.dataOrigin || origin }));

  return new Promise((resolve) => {
    wx.request({
      url: `${base}/api/radar/feed${forceRefresh ? '?refresh=1' : ''}`,
      method: 'GET',
      timeout: 8000,
      success(res) {
        if (res.statusCode === 200 && res.data && Array.isArray(res.data.items)) {
          const payload = {
            ...res.data,
            items: withOrigin(res.data.items, 'live'),
            dataOrigin: 'live',
          };
          app.globalData.itemsCache = payload.items;
          if (payload.feedbackDeltas) {
            wx.setStorageSync('shibei_feedback_deltas', payload.feedbackDeltas);
          }
          resolve(payload);
        } else {
          const items = withOrigin(FALLBACK_ITEMS, 'fallback');
          const payload = {
            items,
            dataOrigin: 'fallback',
            fetchedAt: new Date().toISOString(),
            liveSources: [],
          };
          app.globalData.itemsCache = items;
          resolve(payload);
        }
      },
      fail() {
        const items = withOrigin(FALLBACK_ITEMS, 'fallback');
        const payload = {
          items,
          dataOrigin: 'fallback',
          fetchedAt: new Date().toISOString(),
          liveSources: [],
        };
        app.globalData.itemsCache = items;
        resolve(payload);
      },
    });
  });
}

function submitFeedbackVote(itemId, vote, previousVote) {
  const app = getApp();
  const base = app.globalData.apiBaseUrl;
  return new Promise((resolve) => {
    wx.request({
      url: `${base}/api/radar/feedback`,
      method: 'POST',
      data: { itemId, vote, previousVote },
      timeout: 6000,
      success(res) {
        if (res.statusCode === 200 && res.data && res.data.delta) {
          resolve(res.data.delta);
        } else {
          resolve(null);
        }
      },
      fail() {
        resolve(null);
      },
    });
  });
}

module.exports = {
  CATEGORY_LABELS,
  OBTAIN_LABELS,
  getDataOriginLabel,
  formatCountdown,
  computeFeedbackStats,
  fetchRadarFeed,
  submitFeedbackVote,
};
