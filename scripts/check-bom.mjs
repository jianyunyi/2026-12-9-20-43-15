/**
 * BOM 检查
 *
 * 为什么需要：Windows PowerShell 5.1 的 `Set-Content -Encoding utf8` 会写入
 * UTF-8 BOM（EF BB BF）。微信开发者工具与 Node 的 JSON.parse 都不接受 BOM，
 * 而 PowerShell 的 ConvertFrom-Json 能容忍——所以本地校验很容易漏掉，
 * 直到在小程序里报 "Unexpected token '﻿'"。
 *
 * 用法: node scripts/check-bom.mjs   → 有问题时 exit 1
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const EXTS = new Set([
  '.json', '.js', '.ts', '.tsx', '.wxss', '.wxml',
  '.css', '.md', '.mjs', '.cjs', '.yml', '.yaml', '.html',
]);
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'dist-server', 'data', '.vite', 'coverage',
]);

const offenders = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.env.example') {
      if (entry.isDirectory()) continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full);
      continue;
    }
    if (!EXTS.has(path.extname(entry.name).toLowerCase())) continue;

    const bytes = fs.readFileSync(full);
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      offenders.push(path.relative(ROOT, full));
    }
  }
}

walk(ROOT);

if (offenders.length) {
  console.error(`发现 ${offenders.length} 个文件带 UTF-8 BOM（微信开发者工具会报 JSON 解析错误）：`);
  offenders.sort().forEach((f) => console.error(`  - ${f}`));
  console.error('\n修复: node scripts/fix-bom.mjs');
  process.exit(1);
}

console.log(`BOM 检查通过（扫描 ${EXTS.size} 种文本类型）`);