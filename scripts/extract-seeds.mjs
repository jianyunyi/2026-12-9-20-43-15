/**
 * 从上游 freebie-radar 的 SEEDS 中抽取内置源清单
 *
 * 输入: reference/upstream/seeds.upstream.ts（上游 src/server/collectors/index.ts 原文）
 * 输出: data/sources-catalog.json
 *
 * 为什么不直接 import：上游是 Deno/TS + 数据库依赖，import 会连带拉起
 * db、collectors 等运行时。这里只需要那份静态数组。
 *
 * 两个必须踩过的坑：
 * 1) 声明是 `SEEDS: SourceSeed[] = [`，类型注解里也有 `[]`，
 *    所以要先跳到 `=` 之后再找数组起始。
 * 2) 不能用正则粗暴剥 `//` 注释——URL 里的 `https://` 会被当成注释开头，
 *    把行尾的 `},` 一起吃掉，括号立刻失衡。必须做「字符串感知」的扫描。
 */

import fs from 'node:fs';

const SRC = 'reference/upstream/seeds.upstream.ts';
const OUT = 'config/sources-catalog.json';

const src = fs.readFileSync(SRC, 'utf8');

/** 字符串感知地去掉行注释（URL 里的 // 不受影响） */
function stripLineComments(text) {
  let out = '';
  let quote = null;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (quote) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      out += ch;
      continue;
    }

    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }

    out += ch;
  }
  return out;
}

const startIdx = src.indexOf('export const SEEDS');
if (startIdx < 0) {
  console.error('未找到 SEEDS 定义');
  process.exit(1);
}

const eqIdx = src.indexOf('=', startIdx);
const openBracket = src.indexOf('[', eqIdx);

// 括号配平（字符串感知）
let depth = 0;
let endBracket = -1;
let quote = null;
let escaped = false;

for (let i = openBracket; i < src.length; i += 1) {
  const ch = src[i];

  if (quote) {
    if (escaped) escaped = false;
    else if (ch === '\\') escaped = true;
    else if (ch === quote) quote = null;
    continue;
  }
  if (ch === '"' || ch === "'" || ch === '`') {
    quote = ch;
    continue;
  }

  if (ch === '[') depth += 1;
  else if (ch === ']') {
    depth -= 1;
    if (depth === 0) {
      endBracket = i;
      break;
    }
  }
}

if (endBracket < 0) {
  console.error('SEEDS 数组括号未配平');
  process.exit(1);
}

const body = stripLineComments(src.slice(openBracket, endBracket + 1));

// 按顶层花括号切分对象
const objects = [];
let d = 0;
let s = -1;
quote = null;
escaped = false;

for (let i = 0; i < body.length; i += 1) {
  const ch = body[i];

  if (quote) {
    if (escaped) escaped = false;
    else if (ch === '\\') escaped = true;
    else if (ch === quote) quote = null;
    continue;
  }
  if (ch === '"' || ch === "'" || ch === '`') {
    quote = ch;
    continue;
  }

  if (ch === '{') {
    if (d === 0) s = i;
    d += 1;
  } else if (ch === '}') {
    d -= 1;
    if (d === 0 && s >= 0) {
      objects.push(body.slice(s, i + 1));
      s = -1;
    }
  }
}

const firstString = (text, key) => {
  const m = text.match(new RegExp(`\\b${key}\\s*:\\s*"([^"]*)"`));
  return m ? m[1] : null;
};

const records = objects.map((text) => {
  const enabledMatch = text.match(/\benabled\s*:\s*(true|false)/);
  const intervalMatch = text.match(/\bintervalSec\s*:\s*(\d+)/);

  // 收集对象内全部 url，RSS 源的 feeds 里每条 url 都是真实入口
  const urls = Array.from(text.matchAll(/\burl\s*:\s*"([^"]*)"/g)).map((m) => m[1]);

  return {
    id: firstString(text, 'id'),
    name: firstString(text, 'name'),
    kind: firstString(text, 'kind'),
    enabled: enabledMatch ? enabledMatch[1] === 'true' : false,
    intervalSec: intervalMatch ? Number(intervalMatch[1]) : null,
    urls: Array.from(new Set(urls)),
  };
});

const valid = records.filter((r) => r.id && r.kind);
const seen = new Set();
const dupes = [];
for (const r of valid) {
  if (seen.has(r.id)) dupes.push(r.id);
  seen.add(r.id);
}

fs.mkdirSync('config', { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(valid, null, 2)}\n`, 'utf8');

const byKind = {};
for (const r of valid) byKind[r.kind] = (byKind[r.kind] || 0) + 1;

console.log(`解析源: ${valid.length}（原始对象 ${objects.length}）`);
console.log(`默认启用: ${valid.filter((r) => r.enabled).length}`);
console.log(`带 url 的源: ${valid.filter((r) => r.urls.length).length}，url 总数: ${valid.reduce((n, r) => n + r.urls.length, 0)}`);
console.log(`重复 id: ${dupes.length ? dupes.join(', ') : '无'}`);
console.log('采集器分布:');
Object.entries(byKind)
  .sort((a, b) => b[1] - a[1])
  .forEach(([k, v]) => console.log(`  ${k.padEnd(14)} ${v}`));
console.log(`已写入 ${OUT}`);