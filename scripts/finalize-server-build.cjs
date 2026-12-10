/**
 * 服务端构建收尾
 *
 * tsc 会把 dist-server 当作普通输出目录，但根 package.json 是 "type": "module"，
 * Node 会因此把 .js 当 ESM 解析，而 tsc 产出的是 CommonJS → 启动报错。
 * 这里在输出目录里放一个 {"type":"commonjs"} 的 package.json，划定解析边界。
 */

const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const outDir = path.join(root, 'dist-server');
const entry = path.join(outDir, 'server.js');

if (!fs.existsSync(entry)) {
  console.error('[build:server] 未找到 dist-server/server.js，tsc 可能失败了');
  process.exit(1);
}

fs.writeFileSync(
  path.join(outDir, 'package.json'),
  `${JSON.stringify({ type: 'commonjs' }, null, 2)}\n`,
  'utf8'
);

const stat = fs.statSync(entry);
console.log(`[build:server] 产物就绪: dist-server/server.js (${(stat.size / 1024).toFixed(1)} kB)`);