import { FreebieItem, KeywordRules, PortableSyncPayload } from '../types/radar';

export const DEFAULT_KEYWORD_RULES: KeywordRules = {
  subscribe: ['DeepSeek', 'Epic'],
  block: ['抽奖'],
};

export const SUGGESTED_SUBSCRIBE_KEYWORDS = [
  'DeepSeek',
  'OpenRouter',
  'Epic',
  'Cloudflare',
  '免费域名',
  'Steam',
  'JetBrains',
];

export const SUGGESTED_BLOCK_KEYWORDS = [
  '仅限新用户',
  '需绑海外卡',
  '抽奖',
  '年付',
  '学生包',
];

export function matchKeywordRules(
  item: FreebieItem,
  rules: KeywordRules
): {
  matchedSubscribe: string[];
  matchedBlock: string[];
} {
  const haystack = [
    item.title,
    item.summary,
    item.sourceName,
    item.expiryText,
    ...item.precautions,
  ]
    .join(' ')
    .toLowerCase();

  const matchedSubscribe = rules.subscribe.filter((kw) => {
    const clean = kw.trim().toLowerCase();
    return clean.length > 0 && haystack.includes(clean);
  });

  const matchedBlock = rules.block.filter((kw) => {
    const clean = kw.trim().toLowerCase();
    return clean.length > 0 && haystack.includes(clean);
  });

  return { matchedSubscribe, matchedBlock };
}

export function encodeSyncCode(payload: PortableSyncPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `SHIBEI1:${btoa(binary)}`;
}

function sanitizeStringArray(val: unknown, maxLen: number, maxItemLen: number): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const entry of val) {
    if (typeof entry === 'string') {
      const trimmed = entry.trim().slice(0, maxItemLen);
      if (trimmed && !out.includes(trimmed)) {
        out.push(trimmed);
      }
    }
    if (out.length >= maxLen) break;
  }
  return out;
}

export function decodeSyncCode(raw: string): PortableSyncPayload {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('SHIBEI1:')) {
    throw new Error('口令格式无效，需以 SHIBEI1: 开头');
  }

  const base64Part = trimmed.slice('SHIBEI1:'.length).replace(/\s+/g, '');
  if (!base64Part || base64Part.length > 32768) {
    throw new Error('同步口令长度超出限制');
  }

  let jsonStr: string;
  try {
    const binary = atob(base64Part);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    jsonStr = new TextDecoder().decode(bytes);
  } catch {
    throw new Error('同步口令解码失败，请确认已完整复制');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    throw new Error('同步口令内容已损坏');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('同步口令结构无效');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.v !== 1) {
    throw new Error('不支持的同步口令版本');
  }

  const rawSteps = obj.completedSteps;
  const completedSteps: Record<string, string[]> = {};
  if (rawSteps && typeof rawSteps === 'object' && !Array.isArray(rawSteps)) {
    const entries = Object.entries(rawSteps as Record<string, unknown>).slice(0, 100);
    for (const [k, v] of entries) {
      if (/^[a-zA-Z0-9_-]{2,80}$/.test(k)) {
        completedSteps[k] = sanitizeStringArray(v, 20, 40);
      }
    }
  }

  const rawKeywords = (obj.keywordRules ?? {}) as Record<string, unknown>;

  return {
    v: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    claimedIds: sanitizeStringArray(obj.claimedIds, 100, 80),
    bookmarkedIds: sanitizeStringArray(obj.bookmarkedIds, 100, 80),
    completedSteps,
    keywordRules: {
      subscribe: sanitizeStringArray(rawKeywords.subscribe, 20, 24),
      block: sanitizeStringArray(rawKeywords.block, 20, 24),
    },
    disabledSourceIds: sanitizeStringArray(obj.disabledSourceIds, 50, 60),
    enabledPushRuleIds: sanitizeStringArray(obj.enabledPushRuleIds, 20, 60),
  };
}
