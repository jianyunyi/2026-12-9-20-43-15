/**
 * 剥离 UTF-8 BOM（scripts/check-bom.mjs 的修复端）
 *
 * 只删开头这 3 个字节，其余内容逐字节保留——不重新编码、不改换行符，
 * 避免"修 BOM 顺手把文件写坏"。
 *
 * 用法: node scripts/fix-bom.mjs [--dry]
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DRY = process.argv.includes('--dry');
const EXTS = new Set([
  '.json', '.js', '.ts', '.tsx', '.wxss', '.wxml',
  '.css', '.md', '.mjs', '.cjs', '.yml', '.yaml', '.html',
]);
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'dist-server', 'data', '.vite', 'coverage',
]);

const BOM = [0xef, 0xbb, 0xbf];

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, out);
      continue;
    }
    if (!EXTS.has(path.extname(entry.name).toLowerCase())) continue;

    const bytes = fs.readFileSync(full);
    if (bytes.length >= 3 && bytes[0] === BOM[0] && bytes[1] === BOM[1] && bytes[2] === BOM[2]) {
      out.push({ full, bytes });
    }
  }
  return out;
}

const hits = walk(ROOT, []);

if (!hits.length) {
  console.log('没有需要修复的 BOM');
  process.exit(0);
}

for (const { full, bytes } of hits) {
  const rel = path.relative(ROOT, full);
  if (DRY) {
    console.log(`[dry] ${rel}`);
    continue;
  }
  fs.writeFileSync(full, bytes.subarray(3));
  console.log(`已修复 ${rel}`);
}

console.log(`${DRY ? '待修复' : '已修复'} ${hits.length} 个文件`);