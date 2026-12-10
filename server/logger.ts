/**
 * 结构化日志（JSON Lines）
 *
 * 为什么不用 console：线上要能按 level 过滤、按 requestId 串联一次请求、
 * 被日志采集器直接解析。JSON 单行是成本最低的通用格式。
 *
 * 输出约定：info/debug 走 stdout，warn/error 走 stderr，
 * 便于容器环境分别采集与告警。
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function resolveLevel(): number {
  const raw = (process.env.LOG_LEVEL || 'info').trim().toLowerCase();
  if (raw in LEVEL_ORDER) return LEVEL_ORDER[raw as LogLevel];
  return LEVEL_ORDER.info;
}

/** 不参与序列化的字段名，避免把敏感头写进日志 */
const REDACTED_KEYS = new Set(['authorization', 'cookie', 'set-cookie', 'token', 'password']);

function sanitize(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = '[redacted]';
      continue;
    }
    out[key] = value;
  }
  return out;
}

function emit(level: LogLevel, message: string, fields?: Record<string, unknown>): void {
  if (LEVEL_ORDER[level] < resolveLevel()) return;

  let line: string;
  try {
    line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      msg: message,
      ...(fields ? sanitize(fields) : {}),
    });
  } catch {
    // 字段里有循环引用时退化为纯文本，日志本身不能抛错
    line = JSON.stringify({ ts: new Date().toISOString(), level, msg: message, fields: '[unserializable]' });
  }

  const target = level === 'warn' || level === 'error' ? process.stderr : process.stdout;
  target.write(`${line}\n`);
}

export const logger = {
  debug: (message: string, fields?: Record<string, unknown>) => emit('debug', message, fields),
  info: (message: string, fields?: Record<string, unknown>) => emit('info', message, fields),
  warn: (message: string, fields?: Record<string, unknown>) => emit('warn', message, fields),
  error: (message: string, fields?: Record<string, unknown>) => emit('error', message, fields),
};

/** 把任意抛出物整理成可入日志的结构 */
export function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      errorName: error.name,
      errorMessage: error.message,
      stack: error.stack,
    };
  }
  return { errorMessage: String(error) };
}