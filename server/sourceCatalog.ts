/**
 * 内置源目录
 *
 * 数据来自上游项目 ZiChuanLan/freebie-radar 的 `SEEDS`
 * （src/server/collectors/index.ts），由 scripts/extract-seeds.mjs 抽取为
 * config/sources-catalog.json —— 不手抄、不改写，保证与上游一致。
 *
 * 为什么只读目录、不照搬 117 个采集器：
 * 上游的采集器分成 17 种 kind，其中 linuxdo / telegram / nga / bili / weibo
 * 依赖境外出口、FlareSolverr 过盾或登录态（详见上游 docs/data-sources.md）。
 * 本服务只声明「能在这个环境里真正抓」的那几种，其余在目录里如实标注为
 * unsupported，而不是假装启用后静默返回空列表。
 */

import fs from 'node:fs';
import path from 'node:path';

export type SourceKind =
  | 'rss'
  | 'linuxdo'
  | 'v2ex'
  | 'telegram'
  | 'github-readme'
  | 'ingest'
  | 'nga'
  | 'cctv'
  | 'gamerpower'
  | 'bsky'
  | 'openrouter'
  | 'epic'
  | 'steam'
  | 'cheapshark'
  | 'gog'
  | 'bili'
  | 'weibo';

export interface CatalogEntry {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  intervalSec: number | null;
  urls: string[];
}

export interface CatalogSource extends CatalogEntry {
  /** 本服务是否真的实现了该 kind 的采集 */
  collectable: boolean;
  /** 不可采集时给用户看的原因 */
  limitation: string | null;
}

/** 已实现的采集器：能在普通网络环境下直接跑通 */
const COLLECTABLE = new Set(['rss', 'epic', 'gamerpower', 'v2ex']);

/** 未实现的原因（面向用户，不是内部错误信息） */
const LIMITATIONS: Record<string, string> = {
  linuxdo: '需要境外出口或 FlareSolverr 过盾',
  telegram: 'Telegram 网页版需要境外出口',
  'github-readme': '需要 GitHub API 配额，暂未接入',
  nga: '需要登录态与版块签名',
  cctv: '需要专用解析',
  bsky: '需要 Bluesky 会话',
  openrouter: '需要 OpenRouter 接口适配',
  steam: '需要 Steam 促销接口适配',
  cheapshark: '需要 CheapShark 接口适配',
  gog: '上游已放弃（无稳定免费入口）',
  bili: '需要 wbi 签名',
  weibo: '需要 PC ajax 且噪声过高，上游默认关闭',
  ingest: '仅用于人工入库，不是抓取源',
};

let cache: CatalogSource[] | null = null;

function catalogPath(): string {
  return path.join(process.cwd(), 'config', 'sources-catalog.json');
}

/** 读取目录；文件缺失时返回空数组而不是抛错（缺目录不该让服务起不来） */
export function loadCatalog(): CatalogSource[] {
  if (cache) return cache;

  let raw: CatalogEntry[] = [];
  try {
    raw = JSON.parse(fs.readFileSync(catalogPath(), 'utf8')) as CatalogEntry[];
  } catch {
    cache = [];
    return cache;
  }

  cache = raw
    .filter((entry) => entry && typeof entry.id === 'string' && typeof entry.kind === 'string')
    .map((entry) => ({
      ...entry,
      urls: Array.isArray(entry.urls) ? entry.urls : [],
      collectable: COLLECTABLE.has(entry.kind),
      limitation: COLLECTABLE.has(entry.kind) ? null : LIMITATIONS[entry.kind] || '本服务未实现该采集器',
    }));

  return cache;
}

export interface CatalogSummary {
  total: number;
  enabled: number;
  collectable: number;
  collectableEnabled: number;
  kinds: Array<{ kind: string; total: number; enabled: number; collectable: boolean }>;
}

export function summarizeCatalog(entries: CatalogSource[]): CatalogSummary {
  const byKind = new Map<string, { total: number; enabled: number; collectable: boolean }>();

  for (const entry of entries) {
    const current = byKind.get(entry.kind) || { total: 0, enabled: 0, collectable: entry.collectable };
    current.total += 1;
    if (entry.enabled) current.enabled += 1;
    byKind.set(entry.kind, current);
  }

  return {
    total: entries.length,
    enabled: entries.filter((e) => e.enabled).length,
    collectable: entries.filter((e) => e.collectable).length,
    collectableEnabled: entries.filter((e) => e.collectable && e.enabled).length,
    kinds: Array.from(byKind.entries())
      .map(([kind, v]) => ({ kind, ...v }))
      .sort((a, b) => b.total - a.total),
  };
}

export function getCatalogSource(id: string): CatalogSource | undefined {
  return loadCatalog().find((entry) => entry.id === id);
}

/** 供测试使用 */
export function resetCatalogCache(): void {
  cache = null;
}