/**
 * 无头截图 + 布局诊断
 *
 * 用法: node scripts/shot.mjs <url> <width> <height> <outPath> [fullPage]
 *
 * 为什么不直接用 chrome --screenshot：
 * --window-size 在无头模式下不保证等于视口宽度，会截出「内容溢出」的假象。
 * 这里用 CDP 的 Emulation.setDeviceMetricsOverride 精确设定视口，
 * 并顺带输出 scrollWidth / 超宽元素，便于定位真实布局问题。
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [, , url, widthArg, heightArg, outPath, fullPageArg] = process.argv;
const width = Number(widthArg || 390);
const height = Number(heightArg || 844);
const fullPage = fullPageArg === 'full';
const port = 9422;

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error('未找到 Chrome/Edge');
  process.exit(1);
}

const userDataDir = path.join(process.env.TEMP || '.', `dsh-shot-${Date.now()}`);
const child = spawn(
  chromePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevtools() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch {
      /* 还没起来 */
    }
    await sleep(200);
  }
  throw new Error('devtools 未就绪');
}

let idSeq = 0;
function makeClient(ws) {
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++idSeq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
}

const sleepTimer = (ms) => sleep(ms);

try {
  const browserWsUrl = await waitForDevtools();
  const browserWs = new WebSocket(browserWsUrl);
  await new Promise((res, rej) => {
    browserWs.addEventListener('open', res, { once: true });
    browserWs.addEventListener('error', rej, { once: true });
  });
  const runtimeErrors = [];
  browserWs.addEventListener('message', (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params && msg.params.exceptionDetails;
        runtimeErrors.push((d && (d.exception?.description || d.text)) || 'unknown exception');
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params && msg.params.type === 'error') {
        runtimeErrors.push(
          (msg.params.args || []).map((a) => a.value || a.description || '').join(' ').slice(0, 400)
        );
      }
    } catch {
      /* 忽略非 JSON 帧 */
    }
  });
const browserSend = makeClient(browserWs);

  const { targetId } = await browserSend('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browserSend('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browserSend(method, params, sessionId);

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });

  await send('Page.navigate', { url });
  await sleepTimer(Number(process.env.WAIT_MS || 2600));

  // 可选：点击包含指定文案的按钮（用于切换 tab）
  if (process.env.CLICK_TEXT) {
    const targets = String(process.env.CLICK_TEXT).split(',').map((s) => s.trim()).filter(Boolean);
    for (const target of targets) {
      const clickRes = await send('Runtime.evaluate', {
        expression: `(() => {
          const target = ${JSON.stringify(target)};
          const el = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === target);
          if (el) { el.click(); return 'clicked'; }
          return 'not-found';
        })()`,
        returnByValue: true,
      });
      console.log('点击「' + target + '」:', clickRes.result?.value);
      await sleepTimer(Number(process.env.CLICK_WAIT_MS || 1400));
    }
  }
  const diag = await send('Runtime.evaluate', {
    expression: `(() => {
      const vw = window.innerWidth;
      const sw = document.documentElement.scrollWidth;
      const offenders = [];
      document.querySelectorAll('body *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 1) {
          offenders.push({
            tag: el.tagName.toLowerCase(),
            cls: (el.className || '').toString().slice(0, 90),
            right: Math.round(r.right),
            width: Math.round(r.width),
          });
        }
      });
      offenders.sort((a, b) => b.right - a.right);
      return JSON.stringify({ vw, sw, overflow: sw > vw, top: offenders.slice(0, 8) });
    })()`,
    returnByValue: true,
  });

  console.log('诊断:', diag.result.value);

  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: fullPage,
  });
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  console.log(`截图: ${outPath} (${width}x${height}${fullPage ? ' 全页' : ''})`);

  if (runtimeErrors.length) {
    console.log('页面错误:');
    runtimeErrors.slice(0, 4).forEach((e) => console.log('  -', String(e).split('\n')[0]));
  }

  await browserSend('Target.closeTarget', { targetId });
  browserWs.close();
} finally {
  child.kill();
}




