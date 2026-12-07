// Headless-Chrome driver for Farlight Survey: serves game/, drives it
// over CDP, captures the frozen ?shot= scenes and a live play session,
// and reports console errors. Node 22+ stdlib only (global WebSocket).
//   node shot.mjs shot <name> <out.jpg>
//   node shot.mjs play <out.jpg>
//   node shot.mjs probe
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1252/chrome-linux/chrome';
const PORT = 8941;
const DEBUG_PORT = 9343;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchChrome() {
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${DEBUG_PORT}`, '--window-size=1400,900',
    '--autoplay-policy=no-user-gesture-required', 'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      if (r.ok) return chrome;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('chrome did not start');
}

async function connectPage() {
  const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push('exception: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 400));
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push('console: ' + JSON.stringify(msg.params.args).slice(0, 300));
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      errors.push('log: ' + msg.params.entry.text);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  return { ws, send, errors };
}

async function evalJs(send, expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw new Error('JS error: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  }
  return r.result?.result?.value;
}

async function key(send, code, keyName, type) {
  await send('Input.dispatchKeyEvent', {
    type, code, key: keyName,
    windowsVirtualKeyCode: keyName.length === 1 ? keyName.toUpperCase().charCodeAt(0) : 0,
  });
}
const tap = async (send, code, keyName, hold = 90) => {
  await key(send, code, keyName, 'keyDown');
  await sleep(hold);
  await key(send, code, keyName, 'keyUp');
};
const holdKey = async (send, code, keyName, ms) => {
  await key(send, code, keyName, 'keyDown');
  await sleep(ms);
  await key(send, code, keyName, 'keyUp');
};

async function capture(send, path) {
  const clip = await evalJs(send, `(() => {
    const b = document.getElementById('game').getBoundingClientRect();
    return JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height });
  })()`);
  const box = JSON.parse(clip);
  // Clip inside the 1px border and scale to exactly 1280x720.
  const innerW = box.width - 2;
  const r = await send('Page.captureScreenshot', {
    format: 'jpeg', quality: 86,
    clip: { x: box.x + 1, y: box.y + 1, width: innerW, height: box.height - 2, scale: 1280 / innerW },
  });
  writeFileSync(path, Buffer.from(r.result.data, 'base64'));
  console.log('wrote', path, 'canvas box', clip);
}

const stateExpr = `(() => { const s = window.__farlight.state; return JSON.stringify({
  mode: s.mode, day: s.ship.day, fuel: Math.round(s.ship.fuel), hull: Math.round(s.ship.hull),
  ore: s.ship.ore, credits: s.ship.credits, charted: s.ship.charted,
  x: Math.round(s.ship.x), y: Math.round(s.ship.y),
  speed: Math.round(Math.hypot(s.ship.vx, s.ship.vy)),
  logTail: s.log.slice(-3).map((e) => e.text),
}); })()`;

async function main() {
  const mode = process.argv[2];
  const server = spawn(process.execPath, ['serve.ts', '--port', String(PORT)], {
    cwd: new URL('.', import.meta.url).pathname, stdio: 'ignore',
  });
  await sleep(900);
  const chrome = await launchChrome();
  try {
    const { ws, send, errors } = await connectPage();
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1400, height: 900, deviceScaleFactor: 1, mobile: false,
    });
    if (mode === 'shot') {
      const name = process.argv[3];
      const out = process.argv[4];
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?shot=${name}&seed=7` });
      await sleep(2200);
      console.log('STATE:', await evalJs(send, stateExpr));
      await capture(send, out);
    } else if (mode === 'play') {
      const out = process.argv[3];
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?seed=7` });
      await sleep(1800);
      console.log('TITLE:', await evalJs(send, stateExpr));
      await tap(send, 'Enter', 'Enter');
      await sleep(400);
      // Burn toward Vesper Prime (east-north-east), then scan, then brake.
      await holdKey(send, 'KeyD', 'd', 1500);
      await holdKey(send, 'KeyW', 'w', 700);
      await sleep(2600);
      console.log('CRUISE:', await evalJs(send, stateExpr));
      await tap(send, 'KeyE', 'e');
      await sleep(900);
      console.log('SCAN:', await evalJs(send, stateExpr));
      await holdKey(send, 'Space', ' ', 1200);
      await tap(send, 'KeyF', 'f');
      await sleep(700);
      console.log('INTERACT:', await evalJs(send, stateExpr));
      if (out) await capture(send, out);
    } else if (mode === 'probe') {
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?seed=7` });
      await sleep(1800);
      console.log('STATE:', await evalJs(send, stateExpr));
    }
    await sleep(300);
    console.log(errors.length ? 'CONSOLE ERRORS:\n' + errors.join('\n') : 'NO CONSOLE ERRORS');
    ws.close();
  } finally {
    chrome.kill();
    server.kill();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
