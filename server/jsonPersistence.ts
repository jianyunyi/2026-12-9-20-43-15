/**
 * 通用「内存 Map + JSON 原子落盘」存储
 *
 * 抽出来的原因：搜索热词与投票增量两个模块的落盘需求完全一致
 * （惰性加载、防抖、原子写、损坏降级、退出刷盘），各写一份会漂移。
 *
 * 不做数据库：两者都是小体量计数数据（≤500 条），整份读入内存即可，
 * 引入原生依赖不划算。若日后要多实例共享，替换本模块实现即可，调用方不变。
 */

import fs from 'node:fs';
import path from 'node:path';
import { logger, describeError } from './logger';

export interface PersistentStoreOptions<T> {
  /** 文件名，落在数据目录下 */
  fileName: string;
  /** 条目上限，超出时淘汰最早插入的 */
  maxEntries?: number;
  /** 加载时允许的最大文件体积 */
  maxBytes?: number;
  /** 防抖写盘毫秒数 */
  debounceMs?: number;
  /** 反序列化；返回 null 表示整份数据不可用（视为损坏） */
  hydrate: (raw: unknown) => Array<[string, T]> | null;
  /** 序列化 */
  serialize: (entries: Array<[string, T]>) => unknown;
}

export interface PersistentStore<T> {
  readonly map: Map<string, T>;
  /** 惰性加载，首次访问时读盘 */
  ensureLoaded(): void;
  /** 写入并维护容量上限，同时安排防抖落盘 */
  set(key: string, value: T): void;
  /** 删除一条并安排落盘 */
  remove(key: string): void;
  /** 标记变更，安排一次防抖写盘 */
  schedulePersist(): void;
  /** 立即同步写盘 */
  flush(): void;
  /** 丢弃内存并重新读盘（测试与运维用） */
  reload(): void;
  /** 清空内存（不删文件） */
  resetMemory(): void;
  /** 当前落盘路径；关闭持久化时为空串 */
  getPath(): string;
}

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_DEBOUNCE_MS = 1500;

function resolveDataDir(): string {
  return process.env.SHIBEI_DATA_DIR?.trim() || path.resolve(process.cwd(), 'data');
}

function persistenceDisabled(): boolean {
  return process.env.SHIBEI_DATA_PERSIST === '0';
}

export function createPersistentStore<T>(options: PersistentStoreOptions<T>): PersistentStore<T> {
  const map = new Map<string, T>();
  const maxEntries = options.maxEntries ?? 500;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;

  const filePath = path.join(resolveDataDir(), options.fileName);

  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let exitHookBound = false;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const load = () => {
    loaded = true;
    if (persistenceDisabled()) return;

    try {
      if (!fs.existsSync(filePath)) return;
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size === 0 || stat.size > maxBytes) return;

      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
      const entries = options.hydrate(parsed);
      if (!entries) return;

      for (const [key, value] of entries) {
        if (!key || map.has(key)) continue;
        map.set(key, value);
      }

      // 超出上限时保留最近写入的那批（Map 的尾部是后插入的）
      if (map.size > maxEntries) {
        const keep = Array.from(map.entries()).slice(map.size - maxEntries);
        map.clear();
        for (const [key, value] of keep) map.set(key, value);
      }
    } catch (error) {
      // 文件损坏 / 权限问题一律降级为空表，但必须留下痕迹，否则数据悄悄丢失
      logger.error('persist_load_failed', {
        file: options.fileName,
        ...describeError(error),
      });
      map.clear();
    }
  };

  const ensureLoaded = () => {
    if (!loaded) load();
  };

  const flush = () => {
    clearTimer();
    if (persistenceDisabled()) return;

    try {
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload = options.serialize(Array.from(map.entries()));
      const tmpFile = `${filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmpFile, filePath);
    } catch (error) {
      // 落盘失败不影响本次请求，但必须告警：磁盘满 / 权限问题会导致数据静默丢失
      logger.error('persist_write_failed', {
        file: options.fileName,
        entries: map.size,
        ...describeError(error),
      });
    }
  };

  const schedulePersist = () => {
    if (persistenceDisabled()) return;
    clearTimer();
    timer = setTimeout(flush, debounceMs);
    if (typeof timer.unref === 'function') timer.unref();
  };

  const bindExitHook = () => {
    if (exitHookBound || persistenceDisabled()) return;
    exitHookBound = true;
    // 退出钩子里只能做同步 IO
    process.on('exit', flush);
  };

  // 写入前确保已加载，否则会把磁盘数据覆盖掉
  const ensureReady = () => {
    ensureLoaded();
    bindExitHook();
  };

  return {
    map,
    ensureLoaded: ensureReady,
    set: (key: string, value: T) => {
      ensureReady();
      map.set(key, value);
      // 超出上限时淘汰最早插入的条目
      while (map.size > maxEntries) {
        const oldest = map.keys().next();
        if (oldest.done) break;
        map.delete(oldest.value);
      }
      schedulePersist();
    },
    remove: (key: string) => {
      ensureReady();
      if (map.delete(key)) schedulePersist();
    },
    schedulePersist,
    flush,
    reload: () => {
      map.clear();
      loaded = false;
      clearTimer();
      load();
    },
    resetMemory: () => {
      map.clear();
      loaded = true;
      clearTimer();
    },
    getPath: () => (persistenceDisabled() ? '' : filePath),
  };
}

