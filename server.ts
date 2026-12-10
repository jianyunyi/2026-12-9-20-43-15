import 'dotenv/config';
import express from 'express';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  buildMiniProgramZip,
  listMiniProgramFiles,
  readMiniProgramFileSafe,
} from './server/miniProgramExport';
import {
  flushFeedbackDeltas,
  getAggregatedRadarFeed,
  getFeedbackDeltasPath,
  getFeedbackDeltasSnapshot,
  previewSafeRssFeed,
  recordFeedbackVote,
} from './server/radarEngine';
import {
  getHotKeywords,
  getSearchStatsPath,
  getSearchStatsSize,
  flushSearchStats,
  recordSearchQuery,
} from './server/searchInsights';
import { logger, describeError } from './server/logger';
import { loadCatalog, summarizeCatalog } from './server/sourceCatalog';
import { collectBuiltinFeed } from './server/rssCollector';
import { isRelayConfigured, isRelayOnly } from './server/relayClient';
import {
  authErrorToMessage,
  createSession,
  destroySession,
  exchangeCodeForOpenid,
  flushAuthStores,
  isMockLoginEnabled,
  isWechatConfigured,
  mergeUserState,
  publicUserId,
  readUserState,
  resolveSession,
  updateProfile,
} from './server/wechatAuth';
import { createRateLimiter } from './server/rateLimit';

async function startServer() {
  const app = express();
  const host = process.env.HOST?.trim() || '0.0.0.0';
  const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);
  const port = Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535 ? parsedPort : 3000;

  app.disable('x-powered-by');

  // 反向代理后必须开启，否则 req.ip 全是代理地址，限流会把所有人算成一个来源
  const trustProxy = process.env.TRUST_PROXY?.trim();
  if (trustProxy && trustProxy !== '0' && trustProxy !== 'false') {
    app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
  }

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // 请求 ID + 访问日志：串起一次请求的所有日志，并记录耗时
  app.use((req, res, next) => {
    const requestId =
      typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
        ? req.headers['x-request-id'].trim().slice(0, 64)
        : randomUUID();

    res.setHeader('X-Request-Id', requestId);
    (req as express.Request & { requestId?: string }).requestId = requestId;

    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logger[level]('http_request', {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        ip: req.ip,
      });
    });

    next();
  });

  app.use(express.json({ limit: '64kb' }));

  // 匿名写接口必须限流：否则一条脚本就能刷爆热词库并持续写盘
  const searchLogLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 40,
    name: 'search-log',
    message: '搜索上报过于频繁，请稍后再试',
  });
  const feedbackLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    name: 'feedback',
    message: '投票过于频繁，请稍后再试',
  });
  const loginLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    name: 'wechat-login',
    message: '登录请求过于频繁，请稍后再试',
  });
  const rssPreviewLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 10,
    name: 'rss-preview',
    message: '订阅预览请求过多，请稍后再试',
  });

  const resolvePublicOrigin = (req: express.Request): string | undefined => {
    const configuredOrigin = process.env.APP_URL?.trim();
    if (configuredOrigin && configuredOrigin !== 'MY_APP_URL') {
      return configuredOrigin;
    }
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : req.protocol;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return typeof host === 'string' ? `${proto}://${host}` : undefined;
  };

  // Production health & release readiness check endpoint
  app.get('/api/health', (req, res) => {
    const origin = resolvePublicOrigin(req) ?? '';
    let requestDomain = '';
    try {
      if (origin) requestDomain = new URL(origin).origin;
    } catch {
      requestDomain = '';
    }
    const files = listMiniProgramFiles();
    const distBuilt = fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));
    res.json({
      status: 'ok',
      appName: '拾贝雷达',
      version: '1.0.0',
      serverOrigin: requestDomain,
      miniProgramFileCount: files.length,
      distBuilt,
      customRadarApiConfigured: Boolean(process.env.FREEBIE_RADAR_API_URL?.trim()),
      searchStatsSize: getSearchStatsSize(),
      searchStatsPersisted: Boolean(getSearchStatsPath()),
      feedbackDeltaCount: Object.keys(getFeedbackDeltasSnapshot()).length,
      feedbackDeltasPersisted: Boolean(getFeedbackDeltasPath()),
      relayConfigured: isRelayConfigured(),
      relayOnly: isRelayOnly(),
      wechatLoginConfigured: isWechatConfigured(),
      wechatMockLogin: isMockLoginEnabled(),
      timestamp: new Date().toISOString(),
    });
  });

  // Live aggregated freebie-radar feed API
  app.get('/api/radar/feed', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const payload = await getAggregatedRadarFeed(forceRefresh);
      res.json(payload);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : '拉取雷达数据失败',
      });
    }
  });

  // Lightweight valid / expired community feedback endpoint
  app.post('/api/radar/feedback', feedbackLimiter, (req, res) => {
    const { itemId, vote, previousVote } = req.body ?? {};
    if (typeof itemId !== 'string' || !/^[a-zA-Z0-9_-]{2,80}$/.test(itemId)) {
      res.status(400).json({ error: '无效的条目标识' });
      return;
    }

    const isAllowedVote = (v: unknown): v is 'valid' | 'expired' | null | undefined =>
      v === 'valid' || v === 'expired' || v === null || v === undefined;

    if (!isAllowedVote(vote) || !isAllowedVote(previousVote)) {
      res.status(400).json({ error: '无效的反馈状态' });
      return;
    }

    const delta = recordFeedbackVote(itemId, vote ?? null, previousVote ?? null);
    res.json({ itemId, delta });
  });

  // 搜索行为上报：匿名、只记关键词与次数，不存用户标识
  app.post('/api/search/log', searchLogLimiter, (req, res) => {
    const { query } = req.body ?? {};
    if (typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: '缺少关键词' });
      return;
    }
    if (query.length > 64) {
      res.status(400).json({ error: '关键词过长' });
      return;
    }
    const accepted = recordSearchQuery(query);
    if (!accepted) {
      res.status(400).json({ error: '关键词无效' });
      return;
    }
    res.json({ ok: true });
  });

  // 热门搜索词：窗口内真实搜索热度
  app.get('/api/radar/hot-keywords', (req, res) => {
    const rawLimit = Number.parseInt(String(req.query.limit ?? '6'), 10);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 6;
    res.json({
      keywords: getHotKeywords(limit),
      sampleSize: getSearchStatsSize(),
      updatedAt: new Date().toISOString(),
    });
  });

  /* ---------------- 内置源目录（来自上游 freebie-radar 的 SEEDS） ---------------- */

  app.get('/api/sources/catalog', (_req, res) => {
    const entries = loadCatalog();
    res.json({
      summary: summarizeCatalog(entries),
      sources: entries,
    });
  });

  /* ---------------- 内置源采集（实测可直连的那批 RSS） ---------------- */

  app.get('/api/feed/builtin', async (req, res) => {
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 60) : undefined;
    const force = req.query.force === '1';
    const includeAll = req.query.all === '1';

    try {
      // 默认用「实测可直连的全部源」；?enabled=1 收窄到上游默认启用的那批
      const result = await collectBuiltinFeed({ onlyEnabled: req.query.enabled === '1', force, limit });
      res.json(result);
    } catch (error) {
      logger.error('builtin_feed_failed', describeError(error));
      res.status(502).json({ error: '采集失败，请稍后重试' });
    }
  });

  /* ---------------- 微信登录与用户数据 ---------------- */

  const readBearer = (req: express.Request): string | undefined => {
    const raw = req.headers.authorization;
    if (typeof raw !== 'string') return undefined;
    const match = /^Bearer\s+([A-Za-z0-9]{16,128})$/.exec(raw.trim());
    return match ? match[1] : undefined;
  };

  app.post('/api/auth/wechat-login', loginLimiter, async (req, res) => {
    const { code, nickname, avatarUrl } = (req.body ?? {}) as {
      code?: unknown;
      nickname?: unknown;
      avatarUrl?: unknown;
    };

    if (typeof code !== 'string' || !code.trim()) {
      res.status(400).json({ error: '缺少登录凭证 code' });
      return;
    }

    try {
      const { openid } = await exchangeCodeForOpenid(code.trim());
      const { token, user } = createSession(openid, {
        nickname: typeof nickname === 'string' ? nickname : undefined,
        avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : undefined,
      });
      logger.info('wechat_login_ok', { userId: publicUserId(openid), mock: isMockLoginEnabled() });
      res.json({ token, user });
    } catch (error) {
      const code2 = error instanceof Error ? error.message : 'UNKNOWN';
      const { status, message } = authErrorToMessage(code2);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const session = resolveSession(readBearer(req));
    if (!session) {
      res.status(401).json({ error: '未登录或登录已过期' });
      return;
    }
    res.json({
      user: {
        userId: publicUserId(session.openid),
        nickname: session.nickname,
        avatarUrl: session.avatarUrl,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    destroySession(readBearer(req));
    res.json({ ok: true });
  });

  app.put('/api/auth/profile', (req, res) => {
    const token = readBearer(req);
    const { nickname, avatarUrl } = (req.body ?? {}) as {
      nickname?: unknown;
      avatarUrl?: unknown;
    };
    if (typeof nickname !== 'string' && typeof avatarUrl !== 'string') {
      res.status(400).json({ error: '没有需要更新的字段' });
      return;
    }
    const updated = updateProfile(token ?? '', {
      nickname: typeof nickname === 'string' ? nickname : undefined,
      avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : undefined,
    });
    if (!updated) {
      res.status(401).json({ error: '未登录或登录已过期' });
      return;
    }
    res.json({
      user: {
        userId: publicUserId(updated.openid),
        nickname: updated.nickname,
        avatarUrl: updated.avatarUrl,
      },
    });
  });

  app.get('/api/user/state', (req, res) => {
    const session = resolveSession(readBearer(req));
    if (!session) {
      res.status(401).json({ error: '未登录或登录已过期' });
      return;
    }
    res.json({ state: readUserState(session.openid) });
  });

  app.put('/api/user/state', (req, res) => {
    const session = resolveSession(readBearer(req));
    if (!session) {
      res.status(401).json({ error: '未登录或登录已过期' });
      return;
    }
    const body = (req.body ?? {}) as {
      claimedIds?: unknown;
      bookmarkedIds?: unknown;
      steps?: unknown;
    };
    const toList = (v: unknown) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 2000) : undefined;
    const steps =
      body.steps && typeof body.steps === 'object' && !Array.isArray(body.steps)
        ? (body.steps as Record<string, string[]>)
        : undefined;

    const merged = mergeUserState(session.openid, {
      claimedIds: toList(body.claimedIds),
      bookmarkedIds: toList(body.bookmarkedIds),
      steps,
    });
    res.json({ state: merged });
  });

  // SSRF-protected custom RSS subscription test & ingestion endpoint
  app.post('/api/sources/preview-rss', rssPreviewLimiter, async (req, res) => {
    try {
      const { url, sourceId, sourceName, sourceGroup } = req.body ?? {};
      if (typeof url !== 'string' || !url.trim()) {
        res.status(400).json({ error: '请提供有效的 RSS/Atom 订阅地址' });
        return;
      }
      const safeName =
        typeof sourceName === 'string' && sourceName.trim()
          ? sourceName.trim().slice(0, 40)
          : '自定义订阅源';
      const safeGroup =
        typeof sourceGroup === 'string' && sourceGroup.trim()
          ? sourceGroup.trim().slice(0, 24)
          : '开源与资讯 RSS';
      const safeId =
        typeof sourceId === 'string' && /^[a-zA-Z0-9_-]{2,48}$/.test(sourceId)
          ? sourceId
          : `custom-${Date.now()}`;

      const items = await previewSafeRssFeed(url, safeId, safeName, safeGroup);
      res.json({ items, count: items.length });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : '解析订阅源失败',
      });
    }
  });

  // List native WeChat Mini Program source files
  app.get('/api/miniprogram/files', (_req, res) => {
    try {
      const files = listMiniProgramFiles();
      res.json({ files });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : '读取工程文件列表失败',
      });
    }
  });

  // Read single native WeChat Mini Program source file safely
  app.get('/api/miniprogram/file', (req, res) => {
    try {
      const relPath = typeof req.query.path === 'string' ? req.query.path : '';
      const result = readMiniProgramFileSafe(relPath);
      res.json(result);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : '无法读取指定文件',
      });
    }
  });

  // One-click download native WeChat Mini Program ZIP for WeChat DevTools (supports release config injection)
  app.get('/api/miniprogram/download', (req, res) => {
    try {
      const customApiBase = typeof req.query.apiBase === 'string' ? req.query.apiBase.trim() : '';
      const customAppId = typeof req.query.appid === 'string' ? req.query.appid.trim() : '';
      const customProjectName =
        typeof req.query.projectName === 'string' ? req.query.projectName.trim() : '';

      const origin = customApiBase || resolvePublicOrigin(req);

      const zipBuf = buildMiniProgramZip({
        serverOrigin: origin,
        appId: customAppId || undefined,
        projectName: customProjectName || undefined,
      });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="shibei-radar-miniprogram.zip"'
      );
      res.setHeader('Content-Length', String(zipBuf.length));
      res.send(zipBuf);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : '打包小程序工程失败',
      });
    }
  });

  // API 404：避免未知接口落到前端 index.html 返回 200
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: '接口不存在' });
  });


  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // 统一错误兜底：区分「客户端错误」与「服务端错误」，
  // body-parser 的 JSON 语法错误自带 4xx 状态，不能一律吞成 500。
  app.use((error: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const requestId = (req as express.Request & { requestId?: string }).requestId;
    const candidate = error as { status?: number; statusCode?: number };
    const status = candidate?.status ?? candidate?.statusCode;
    const isClientError = typeof status === 'number' && status >= 400 && status < 500;

    if (isClientError) {
      logger.warn('client_request_error', {
        requestId,
        method: req.method,
        path: req.path,
        status,
        ...describeError(error),
      });
    } else {
      logger.error('unhandled_request_error', {
        requestId,
        method: req.method,
        path: req.path,
        ...describeError(error),
      });
    }

    if (res.headersSent) {
      res.end();
      return;
    }

    if (isClientError) {
      res.status(status).json({
        error: status === 413 ? '请求体过大' : '请求格式不正确',
        requestId,
      });
      return;
    }

    res.status(500).json({ error: '服务内部错误', requestId });
  });
  const server = app.listen(port, host, () => {
    logger.info('server_started', {
      host,
      port,
      nodeEnv: process.env.NODE_ENV || 'development',
      pid: process.pid,
      trustProxy: process.env.TRUST_PROXY?.trim() || 'off',
      persist: process.env.SHIBEI_DATA_PERSIST === '0' ? 'off' : 'json',
      appUrl: process.env.APP_URL?.trim() || '(derived from request)',
    });
  });

  // 监听失败（最常见是端口被占用）直接给出可定位的错误后退出，
  // 否则会落到 uncaughtException → shutdown → "Server is not running" 的噪音链路
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      logger.error('server_port_in_use', { host, port });
    } else {
      logger.error('server_listen_failed', describeError(error));
    }
    process.exit(1);
  });

  // 优雅关闭：滚动发布时先落盘再断开，避免丢掉防抖窗口内的投票与热词
  let shuttingDown = false;

  const shutdown = (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('shutdown_started', { signal });

    try {
      flushSearchStats();
      flushFeedbackDeltas();
      flushAuthStores();
    } catch (error) {
      logger.error('shutdown_flush_failed', describeError(error));
    }

    const forceExit = setTimeout(() => {
      logger.error('shutdown_forced', { reason: 'close_timeout' });
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close((error) => {
      if (error) {
        logger.error('shutdown_close_failed', describeError(error));
        process.exit(1);
        return;
      }
      logger.info('shutdown_complete', { signal });
      process.exit(exitCode);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('unhandled_rejection', describeError(reason));
  });

  process.on('uncaughtException', (error) => {
    logger.error('uncaught_exception', describeError(error));
    shutdown('uncaughtException', 1);
  });
}

startServer();
















