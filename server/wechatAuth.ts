/**
 * 微信登录（小程序 code2session）
 *
 * 流程：小程序 wx.login() 拿 code → 本服务用 appid+secret 换 openid/session_key
 *      → 本服务签发自己的 token → 小程序后续带 Authorization: Bearer <token>
 *
 * 为什么不让小程序直接用 openid：openid 一旦泄露即可冒充用户，
 * 且不能撤销。签发自有 token 才能过期、注销、按设备下线。
 *
 * 配置（缺一不可，缺了会明确报错而不是静默失败）：
 *   WECHAT_APPID   小程序 AppID
 *   WECHAT_SECRET  小程序 AppSecret（微信后台生成，绝不能提交进仓库）
 *   WECHAT_MOCK_LOGIN=1  仅本地联调用：跳过微信校验，生成稳定的假 openid
 */

import { createHash, randomUUID } from 'node:crypto';
import { createPersistentStore } from './jsonPersistence';
import { logger, describeError } from './logger';

/** 会话有效期：7 天；期间每次使用顺延 */
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface SessionRecord {
  openid: string;
  nickname: string;
  avatarUrl: string;
  createdAt: number;
  lastSeenAt: number;
}

interface UserRecord {
  openid: string;
  nickname: string;
  avatarUrl: string;
  createdAt: number;
  lastLoginAt: number;
}

interface UserState {
  claimedIds: string[];
  bookmarkedIds: string[];
  steps: Record<string, string[]>;
  updatedAt: number;
}

const sessions = createPersistentStore<SessionRecord>({
  fileName: 'auth-sessions.json',
  maxEntries: 5000,
  hydrate: (raw) => {
    if (!Array.isArray(raw)) return null;
    const cutoff = Date.now() - SESSION_TTL_MS;
    const out: Array<[string, SessionRecord]> = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const token = typeof rec.token === 'string' ? rec.token : '';
      const openid = typeof rec.openid === 'string' ? rec.openid : '';
      const lastSeenAt = typeof rec.lastSeenAt === 'number' ? rec.lastSeenAt : 0;
      if (!token || !openid || lastSeenAt < cutoff) continue;
      out.push([
        token,
        {
          openid,
          nickname: typeof rec.nickname === 'string' ? rec.nickname : '',
          avatarUrl: typeof rec.avatarUrl === 'string' ? rec.avatarUrl : '',
          createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : lastSeenAt,
          lastSeenAt,
        },
      ]);
    }
    return out;
  },
  serialize: (entries) =>
    entries.map(([token, s]) => ({
      token,
      openid: s.openid,
      nickname: s.nickname,
      avatarUrl: s.avatarUrl,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
    })),
});

const users = createPersistentStore<UserRecord>({
  fileName: 'auth-users.json',
  maxEntries: 20000,
  hydrate: (raw) => {
    if (!Array.isArray(raw)) return null;
    const out: Array<[string, UserRecord]> = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const openid = typeof rec.openid === 'string' ? rec.openid : '';
      if (!openid) continue;
      out.push([
        openid,
        {
          openid,
          nickname: typeof rec.nickname === 'string' ? rec.nickname : '',
          avatarUrl: typeof rec.avatarUrl === 'string' ? rec.avatarUrl : '',
          createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
          lastLoginAt: typeof rec.lastLoginAt === 'number' ? rec.lastLoginAt : Date.now(),
        },
      ]);
    }
    return out;
  },
  serialize: (entries) => entries.map(([, u]) => ({ ...u })),
});

const states = createPersistentStore<UserState>({
  fileName: 'user-states.json',
  maxEntries: 20000,
  hydrate: (raw) => {
    if (!Array.isArray(raw)) return null;
    const out: Array<[string, UserState]> = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const openid = typeof rec.openid === 'string' ? rec.openid : '';
      if (!openid) continue;
      const arr = (v: unknown) =>
        Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 2000) : [];
      const steps: Record<string, string[]> = {};
      if (rec.steps && typeof rec.steps === 'object' && !Array.isArray(rec.steps)) {
        for (const [k, v] of Object.entries(rec.steps as Record<string, unknown>)) {
          if (!k) continue;
          const list = arr(v);
          if (list.length) steps[k] = list;
        }
      }
      out.push([
        openid,
        {
          claimedIds: arr(rec.claimedIds),
          bookmarkedIds: arr(rec.bookmarkedIds),
          steps,
          updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
        },
      ]);
    }
    return out;
  },
  serialize: (entries) => entries.map(([openid, s]) => ({ openid, ...s })),
});

/* ---------------- 对外身份 ---------------- */

/** 不直接外泄 openid：给客户端一个稳定的短标识 */
export function publicUserId(openid: string): string {
  return createHash('sha256').update(openid).digest('hex').slice(0, 10);
}

export function isWechatConfigured(): boolean {
  return Boolean(process.env.WECHAT_APPID?.trim() && process.env.WECHAT_SECRET?.trim());
}

export function isMockLoginEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') return false; // 生产永不开
  return process.env.WECHAT_MOCK_LOGIN === '1';
}

interface Code2SessionResult {
  openid: string;
  unionid?: string;
}

/** 用 code 换 openid；失败抛出带可读原因的 Error */
export async function exchangeCodeForOpenid(code: string): Promise<Code2SessionResult> {
  if (!code || typeof code !== 'string' || code.length > 256) {
    throw new Error('INVALID_CODE');
  }

  if (isMockLoginEnabled()) {
    const openid = `mock_${createHash('sha256').update(code).digest('hex').slice(0, 24)}`;
    logger.warn('wechat_login_mock', { openid: publicUserId(openid) });
    return { openid };
  }

  const appid = process.env.WECHAT_APPID?.trim();
  const secret = process.env.WECHAT_SECRET?.trim();
  if (!appid || !secret) throw new Error('WECHAT_NOT_CONFIGURED');

  const url = new URL('https://api.weixin.qq.com/sns/jscode2session');
  url.searchParams.set('appid', appid);
  url.searchParams.set('secret', secret);
  url.searchParams.set('js_code', code);
  url.searchParams.set('grant_type', 'authorization_code');

  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    logger.error('wechat_jscode2session_http_error', { status: res.status });
    throw new Error('WECHAT_UPSTREAM_ERROR');
  }

  const payload = (await res.json()) as {
    openid?: string;
    unionid?: string;
    errcode?: number;
    errmsg?: string;
  };

  if (payload.errcode || !payload.openid) {
    logger.warn('wechat_jscode2session_failed', {
      errcode: payload.errcode,
      errmsg: payload.errmsg,
    });
    // 40029/40163 = code 无效或已被使用，属于客户端问题
    if (payload.errcode === 40029 || payload.errcode === 40163) throw new Error('INVALID_CODE');
    if (payload.errcode === 45011) throw new Error('TOO_FREQUENT');
    throw new Error('WECHAT_UPSTREAM_ERROR');
  }

  return { openid: payload.openid, unionid: payload.unionid };
}

/** 建立会话，返回 token 与用户档案 */
export function createSession(
  openid: string,
  profile?: { nickname?: string; avatarUrl?: string }
): { token: string; user: { userId: string; nickname: string; avatarUrl: string } } {
  const now = Date.now();
  const existingUser = users.map.get(openid);
  const nickname = (profile?.nickname || existingUser?.nickname || '').trim().slice(0, 24);
  const avatarUrl = (profile?.avatarUrl || existingUser?.avatarUrl || '').trim().slice(0, 512);

  users.set(openid, {
    openid,
    nickname,
    avatarUrl,
    createdAt: existingUser?.createdAt ?? now,
    lastLoginAt: now,
  });

  const token = randomUUID().replace(/-/g, '');
  sessions.set(token, {
    openid,
    nickname,
    avatarUrl,
    createdAt: now,
    lastSeenAt: now,
  });

  return { token, user: { userId: publicUserId(openid), nickname, avatarUrl } };
}

/** 解析 token；过期或不存在返回 null */
export function resolveSession(token: string | undefined): SessionRecord | null {
  if (!token) return null;
  const record = sessions.map.get(token);
  if (!record) return null;
  if (Date.now() - record.lastSeenAt > SESSION_TTL_MS) {
    sessions.remove(token);
    return null;
  }
  // 滑动续期，避免活跃用户被强制重登
  sessions.set(token, { ...record, lastSeenAt: Date.now() });
  return record;
}

export function destroySession(token: string | undefined): void {
  if (token) sessions.remove(token);
}

export function updateProfile(
  token: string,
  profile: { nickname?: string; avatarUrl?: string }
): SessionRecord | null {
  const record = resolveSession(token);
  if (!record) return null;
  const nickname = (profile.nickname ?? record.nickname).trim().slice(0, 24);
  const avatarUrl = (profile.avatarUrl ?? record.avatarUrl).trim().slice(0, 512);
  const next = { ...record, nickname, avatarUrl };
  sessions.set(token, next);

  const user = users.map.get(record.openid);
  if (user) users.set(record.openid, { ...user, nickname, avatarUrl });
  return next;
}

/* ---------------- 用户数据同步 ---------------- */

export function readUserState(openid: string): UserState | null {
  return states.map.get(openid) ?? null;
}

/** 合并写入：id 取并集，步骤按条目合并去重 */
export function mergeUserState(
  openid: string,
  patch: Partial<Omit<UserState, 'updatedAt'>>
): UserState {
  const current = states.map.get(openid) ?? {
    claimedIds: [],
    bookmarkedIds: [],
    steps: {},
    updatedAt: 0,
  };

  const union = (a: string[], b: string[] | undefined) =>
    Array.from(new Set([...(a || []), ...(b || [])])).slice(0, 2000);

  const mergedSteps: Record<string, string[]> = { ...current.steps };
  if (patch.steps) {
    for (const [itemId, list] of Object.entries(patch.steps)) {
      if (!itemId || !Array.isArray(list)) continue;
      mergedSteps[itemId] = Array.from(new Set([...(mergedSteps[itemId] || []), ...list])).slice(0, 100);
    }
  }

  const next: UserState = {
    claimedIds: union(current.claimedIds, patch.claimedIds),
    bookmarkedIds: union(current.bookmarkedIds, patch.bookmarkedIds),
    steps: mergedSteps,
    updatedAt: Date.now(),
  };

  states.set(openid, next);
  return next;
}

/** 供测试与运维使用 */
export function resetAuthStores(): void {
  sessions.resetMemory();
  users.resetMemory();
  states.resetMemory();
}

export function flushAuthStores(): void {
  sessions.flush();
  users.flush();
  states.flush();
}

export function authStorePaths(): string[] {
  return [sessions.getPath(), users.getPath(), states.getPath()].filter(Boolean);
}

/** 统一把内部错误码翻译成给用户看的文案 */
export function authErrorToMessage(code: string): { status: number; message: string } {
  switch (code) {
    case 'INVALID_CODE':
      return { status: 400, message: '登录凭证已失效，请重试' };
    case 'TOO_FREQUENT':
      return { status: 429, message: '登录过于频繁，请稍后再试' };
    case 'WECHAT_NOT_CONFIGURED':
      return { status: 503, message: '服务端未配置微信登录，请先在后台设置 AppID 与 AppSecret' };
    case 'WECHAT_UPSTREAM_ERROR':
      return { status: 502, message: '微信服务暂时不可用，请稍后重试' };
    default:
      logger.error('wechat_login_unknown_error', describeError(code));
      return { status: 500, message: '登录失败，请稍后重试' };
  }
}