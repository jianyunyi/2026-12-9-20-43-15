export type ContentKind = 'freebie' | 'deal' | 'opensource' | 'info';

export type ObtainMode = 'free' | 'conditional' | 'trial' | 'promo' | 'lottery';

export type RadarCategory = 'ai' | 'vps' | 'game' | 'software' | 'media' | 'cloud' | 'dev';

export type MiniTab = 'today' | 'guides' | 'sources' | 'stats' | 'mine';

export type AccentPreset = 'wechat' | 'vermilion' | 'cobalt';

export type FeedDensity = 'standard' | 'compact';

export type WorkbenchSection = 'prototype' | 'flows' | 'tokens' | 'channels';

export interface TutorialStep {
  id: string;
  title: string;
  detail: string;
  copyLabel?: string;
  copyValue?: string;
  tip?: string;
}

export interface FreebieItem {
  id: string;
  title: string;
  summary: string;
  kind: ContentKind;
  obtain: ObtainMode;
  category: RadarCategory;
  sourceId: string;
  sourceName: string;
  sourceGroup: string;
  valueLabel: string;
  estimatedYuan: number;
  expiryText: string;
  expiresAt?: string;
  difficulty: '入门' | '进阶' | '长期';
  readMinutes: number;
  publishedAgo: string;
  verifiedCount: number;
  expiredReports?: number;
  coverImage?: string;
  featured?: boolean;
  entryUrl: string;
  precautions: string[];
  steps: TutorialStep[];
  /** Provenance used to distinguish real feeds from curated or offline sample entries. */
  dataOrigin?: 'live' | 'sample' | 'fallback';
}

export type FeedbackVote = 'valid' | 'expired';

export interface FeedbackDelta {
  validDelta: number;
  expiredDelta: number;
}

export interface ItemFeedbackStats {
  validCount: number;
  expiredCount: number;
  expiredRatio: number;
  isLikelyExpired: boolean;
}

export interface RadarSource {
  id: string;
  name: string;
  group: '开发者社区' | '游戏与软件限免' | '开源与资讯 RSS';
  parserType: 'API 直连' | 'RSS 订阅' | '结构化抓取' | '社区聚合';
  implementationStatus: 'live' | 'planned' | 'preview';
  enabled: boolean;
  todayCount: number;
  categories: RadarCategory[];
  description: string;
  repoSeedPath: string;
}

export interface PushRule {
  id: string;
  title: string;
  subtitle: string;
  enabled: boolean;
  schedule: string;
}

export interface KeywordRules {
  subscribe: string[];
  block: string[];
}

export interface PortableSyncPayload {
  v: 1;
  exportedAt: string;
  claimedIds: string[];
  bookmarkedIds: string[];
  completedSteps: Record<string, string[]>;
  keywordRules: KeywordRules;
  disabledSourceIds: string[];
  enabledPushRuleIds: string[];
}


