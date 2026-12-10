const DEFAULT_KEYWORD_RULES = {
  subscribe: ['DeepSeek', 'Epic'],
  block: ['抽奖'],
};

const SUGGESTED_SUBSCRIBE_KEYWORDS = [
  'DeepSeek',
  'OpenRouter',
  'Epic',
  'Cloudflare',
  '免费域名',
  'Steam',
  'JetBrains',
];

const SUGGESTED_BLOCK_KEYWORDS = [
  '仅限新用户',
  '需绑海外卡',
  '抽奖',
  '年付',
  '学生包',
];

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8ToBytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
}

function bytesToUtf8(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) {
      out += String.fromCharCode(b1);
    } else if (b1 >= 0xc0 && b1 < 0xe0 && i < bytes.length) {
      const b2 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f));
    } else if (b1 >= 0xe0 && b1 < 0xf0 && i + 1 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f));
    } else if (b1 >= 0xf0 && i + 2 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const b4 = bytes[i++];
      let cp =
        ((b1 & 0x07) << 18) |
        ((b2 & 0x3f) << 12) |
        ((b3 & 0x3f) << 6) |
        (b4 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

function encodeBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += hasB1 ? BASE64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += hasB2 ? BASE64_CHARS[b2 & 63] : '=';
  }
  return out;
}

function decodeBase64(str) {
  const clean = str.replace(/\s+/g, '');
  if (clean.length % 4 !== 0) {
    throw new Error('Base64 长度无效');
  }
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? -1 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? -1 : BASE64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || (clean[i + 2] !== '=' && c2 < 0) || (clean[i + 3] !== '=' && c3 < 0)) {
      throw new Error('Base64 字符无效');
    }
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
  }
  return bytes;
}

function getStoredKeywordRules() {
  const saved = wx.getStorageSync('shibei_keyword_rules');
  if (saved && Array.isArray(saved.subscribe) && Array.isArray(saved.block)) {
    return saved;
  }
  return {
    subscribe: DEFAULT_KEYWORD_RULES.subscribe.slice(),
    block: DEFAULT_KEYWORD_RULES.block.slice(),
  };
}

function saveKeywordRules(rules) {
  wx.setStorageSync('shibei_keyword_rules', rules);
}

function matchKeywordRules(item, rules) {
  const haystack = [
    item.title || '',
    item.summary || '',
    item.sourceName || '',
    item.expiryText || '',
    ...(Array.isArray(item.precautions) ? item.precautions : []),
  ]
    .join(' ')
    .toLowerCase();

  const matchedSubscribe = (rules.subscribe || []).filter((kw) => {
    const clean = String(kw || '').trim().toLowerCase();
    return clean.length > 0 && haystack.includes(clean);
  });

  const matchedBlock = (rules.block || []).filter((kw) => {
    const clean = String(kw || '').trim().toLowerCase();
    return clean.length > 0 && haystack.includes(clean);
  });

  return { matchedSubscribe, matchedBlock };
}

function sanitizeStringArray(val, maxLen, maxItemLen) {
  if (!Array.isArray(val)) return [];
  const out = [];
  for (let i = 0; i < val.length; i++) {
    if (typeof val[i] === 'string') {
      const trimmed = val[i].trim().slice(0, maxItemLen);
      if (trimmed && out.indexOf(trimmed) === -1) {
        out.push(trimmed);
      }
    }
    if (out.length >= maxLen) break;
  }
  return out;
}

function encodeSyncCode(payload) {
  const json = JSON.stringify(payload);
  return `SHIBEI1:${encodeBase64(utf8ToBytes(json))}`;
}

function decodeSyncCode(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed.startsWith('SHIBEI1:')) {
    throw new Error('口令格式无效，需以 SHIBEI1: 开头');
  }
  const base64Part = trimmed.slice('SHIBEI1:'.length).replace(/\s+/g, '');
  if (!base64Part || base64Part.length > 32768) {
    throw new Error('同步口令长度超出限制');
  }

  let parsed;
  try {
    const jsonStr = bytesToUtf8(decodeBase64(base64Part));
    parsed = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error('同步口令解码失败，请确认已完整复制');
  }

  if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) {
    throw new Error('不支持的同步口令版本或结构无效');
  }

  const completedSteps = {};
  if (parsed.completedSteps && typeof parsed.completedSteps === 'object' && !Array.isArray(parsed.completedSteps)) {
    const keys = Object.keys(parsed.completedSteps).slice(0, 100);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (/^[a-zA-Z0-9_-]{2,80}$/.test(k)) {
        completedSteps[k] = sanitizeStringArray(parsed.completedSteps[k], 20, 40);
      }
    }
  }

  const rawKw = parsed.keywordRules || {};

  return {
    v: 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    claimedIds: sanitizeStringArray(parsed.claimedIds, 100, 80),
    bookmarkedIds: sanitizeStringArray(parsed.bookmarkedIds, 100, 80),
    completedSteps,
    keywordRules: {
      subscribe: sanitizeStringArray(rawKw.subscribe, 20, 24),
      block: sanitizeStringArray(rawKw.block, 20, 24),
    },
    disabledSourceIds: sanitizeStringArray(parsed.disabledSourceIds, 50, 60),
    enabledPushRuleIds: sanitizeStringArray(parsed.enabledPushRuleIds, 20, 60),
  };
}

module.exports = {
  DEFAULT_KEYWORD_RULES,
  SUGGESTED_SUBSCRIBE_KEYWORDS,
  SUGGESTED_BLOCK_KEYWORDS,
  getStoredKeywordRules,
  saveKeywordRules,
  matchKeywordRules,
  encodeSyncCode,
  decodeSyncCode,
};
