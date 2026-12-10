// Glasses check in the Even Hub simulator, with synthetic data only.
// Drives home -> start -> set done -> rest -> skip -> next exercise -> menu -> long-press adjust -> finish
// -> root double press, through the simulator's automation API (the same gestures as the G2 touchpads),
// saves a framebuffer screenshot of each screen to store/screenshots/, and asserts on the pixels and on
// the SDK calls the app made. Usage: npm run build && npm run test:simulator
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { decodePng, litPixels } from './png.mjs';
import { demoBackup } from './demo-data.mjs';
import { isLocal } from './browser-route.mjs';
import { DISPLAY, REST_DIGITS, RIGHT_INSET } from '../src/layout.ts';

const PORT = 5192, AUTOMATION = 9910, CDP = 9250;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const API = `http://127.0.0.1:${AUTOMATION}`;
const root = fileURLToPath(new URL('..', import.meta.url));
const shots = fileURLToPath(new URL('../store/screenshots/', import.meta.url));
const local = fileURLToPath(new URL('../.local/', import.meta.url));
await mkdir(shots, { recursive: true });
await mkdir(local, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const server = await preview({ root, preview: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'warn' });
const require = createRequire(import.meta.url);
const exe = require.resolve(`@evenrealities/sim-${process.platform}-${process.arch}/bin/${process.platform === 'win32' ? 'evenhub-simulator.exe' : 'evenhub-simulator'}`);
const config = `${local}simulator.toml`;
await writeFile(config, '', { flag: 'a' });
const webviewData = `${local}sim-webview2-${Date.now()}`;
// The simulator's WebView only loads 127.0.0.1. With an approved proxy configured, external hosts would
// go through it (loopback and the local IPC channel bypass it); the run also asserts no external request.
const proxy = process.env.WG_BROWSER_PROXY?.trim();
const browserArgs = [`--remote-debugging-port=${CDP}`, ...(proxy ? [`--proxy-server=${proxy}`, '--proxy-bypass-list=127.0.0.1;localhost;ipc.localhost'] : [])];
const sim = spawn(exe, ['--config', config, `${ORIGIN}/?test=1`, '--automation-port', String(AUTOMATION)], {
  cwd: local, stdio: 'ignore',
  env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: webviewData, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: browserArgs.join(' ') },
});

const result = { generatedAt: new Date().toISOString(), result: 'FAIL', simulator: '0.9.5', screenshots: [], checks: [], syntheticDataOnly: true };
let browser;

async function until(label, probe, timeout = 30_000) {
  const end = Date.now() + timeout;
  for (;;) {
    try { const value = await probe(); if (value) return value; } catch { /* not ready yet */ }
    if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
    await wait(250);
  }
}

async function input(action) {
  const response = await fetch(`${API}/api/input`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
  assert.ok(response.ok, `input ${action}: ${response.status}`);
}

try {
  await until('simulator automation API', async () => (await fetch(`${API}/api/ping`)).ok);
  browser = await until('simulator WebView over CDP', () => chromium.connectOverCDP(`http://127.0.0.1:${CDP}`));
  const page = await until('app page', () => browser.contexts().flatMap(c => c.pages()).find(p => p.url().startsWith(ORIGIN)));
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => requests.push(request.url()));
  // Record the SDK calls the page makes (method and data), without changing them.
  await page.addInitScript(() => {
    window.__calls = [];
    const hook = () => {
      const host = window.flutter_inappwebview;
      if (!host?.callHandler) { setTimeout(hook, 1); return; }
      if (host.__wgHooked) return;
      host.__wgHooked = true;
      const original = host.callHandler.bind(host);
      host.callHandler = async (name, ...args) => {
        let message;
        try { message = typeof args[0] === 'string' ? JSON.parse(args[0]) : args[0]; } catch { /* not JSON */ }
        if (message?.method) {
          const data = message.method === 'updateImageRawData' ? { containerName: message.data?.containerName, bytes: message.data?.imageData?.length } : message.data;
          window.__calls.push({ at: Date.now(), method: message.method, data });
        }
        return original(name, ...args);
      };
    };
    hook();
  });
  await page.reload();
  await until('app ready', () => page.evaluate(() => !!window.__wg));

  // Seed synthetic data through the phone page's own restore flow (real SDK storage in the simulator).
  await page.click('[data-tab="settings"]');
  await page.fill('#import-text', demoBackup());
  await page.click('#check-import');
  await page.click('#confirm-import');
  await page.getByText('Backup restored.').waitFor();
  await page.click('[data-tab="today"]');
  result.checks.push('synthetic backup restored through the phone page into simulator SDK storage');

  const state = () => page.evaluate(() => {
    const app = window.__wg.app;
    return { view: app.view.kind, phase: app.active?.phase ?? null, position: app.active?.position ?? null, logged: app.active?.logged.length ?? 0, history: app.data.history.length };
  });
  const settle = async () => { await page.evaluate(() => window.__wg.settle()); await wait(450); };
  const demoClock = minutes => page.evaluate(m => {
    const app = window.__wg.app;
    app.active = { ...app.active, startedAt: Date.now() - m * 60_000 };
    app.render(Date.now());
  }, minutes);
  let shotNumber = 0;
  async function shot(name, expectations = {}) {
    await settle();
    const response = await fetch(`${API}/api/screenshot/glasses`);
    assert.ok(response.ok);
    const buffer = Buffer.from(await response.arrayBuffer());
    const png = decodePng(buffer);
    assert.deepEqual([png.width, png.height], [DISPLAY.width, DISPLAY.height]);
    const lit = litPixels(png);
    assert.ok(lit > 500, `${name}: framebuffer nearly blank (${lit})`);
    // Right-edge correction: nothing the app draws reaches the last RIGHT_INSET columns.
    const edge = litPixels(png, { x: DISPLAY.width - RIGHT_INSET, y: 0, width: RIGHT_INSET, height: DISPLAY.height });
    if (!expectations.system) assert.equal(edge, 0, `${name}: ${edge} lit pixels inside the right inset`);
    if (expectations.digits) assert.ok(litPixels(png, REST_DIGITS) > 2000, `${name}: big countdown digits missing`);
    const file = `${String(++shotNumber).padStart(2, '0')}-${name}.png`;
    await writeFile(`${shots}${file}`, buffer);
    result.screenshots.push({ file: `store/screenshots/${file}`, litPixels: lit, state: await state() });
    return lit;
  }

  // 1. Home: today's routine.
  await page.evaluate(() => window.__wg.app.home(Date.now()));
  assert.equal((await state()).view, 'home');
  await shot('home');
  // 2. Press: start; the first set.
  await input('click');
  await until('set screen', async () => (await state()).phase === 'set');
  // Demo clock: the run takes seconds, so the synthetic workout is dated a few minutes back to make the
  // elapsed time on the screenshots realistic. The pixels are still exactly what the app renders.
  await demoClock(4);
  await shot('set');
  // 3. Press: set done, rest with the big countdown.
  await input('click');
  await until('rest', async () => (await state()).phase === 'rest');
  await wait(1200);
  await shot('rest', { digits: true });
  // 4. Press: skip rest; GO on the next set.
  await input('click');
  await until('GO set', async () => (await state()).phase === 'set');
  await shot('go');
  // 5. Swipe: next exercise.
  await input('down');
  await until('next exercise', async () => (await state()).position.exercise === 1);
  await shot('next-exercise');
  // 6. Double press: workout menu; double press again goes back.
  await input('double_click');
  await until('menu', async () => (await state()).view === 'menu');
  await shot('menu');
  await input('double_click');
  await until('back to the workout', async () => (await state()).view === 'workout');
  // 7. Long press: log the actual reps.
  await input('long_press');
  await input('long_press_release');
  await until('adjust', async () => (await state()).view === 'adjust');
  await input('down');
  await shot('log-actual');
  await input('click');
  await until('logged actual reps', async () => (await state()).logged === 2);
  const actual = await page.evaluate(() => window.__wg.app.active.logged[1].reps);
  assert.equal(actual, 9, 'long press then swipe down logs target - 1');
  result.checks.push('long press opens the reps adjust; swipe changes it; press logs it');
  await demoClock(37);
  // 8. Work through the rest of the routine: press skips each rest and completes each set.
  for (let i = 0; i < 80 && (await state()).view !== 'finish'; i++) {
    await input('click');
    await wait(250);
    await page.evaluate(() => window.__wg.settle());
  }
  const finished = await state();
  assert.equal(finished.view, 'finish');
  await shot('finish');
  result.checks.push('every set completed from glasses input alone; session saved to history');
  // 9. Press: back home; the week count includes the new session.
  await input('click');
  await until('home again', async () => (await state()).view === 'home');
  await shot('home-after');
  // 10. Root double press: the system exit dialog via shutDownPageContainer(1).
  const before = await page.evaluate(() => window.__calls.length);
  await input('double_click');
  await until('shutDownPageContainer call', () => page.evaluate(n => window.__calls.slice(n).some(c => c.method === 'shutDownPageContainer'), before));
  const exitCall = await page.evaluate(n => window.__calls.slice(n).find(c => c.method === 'shutDownPageContainer'), before);
  assert.equal(JSON.stringify(exitCall.data).includes('1'), true, `exit mode 1 expected: ${JSON.stringify(exitCall.data)}`);
  // The simulator clears the display here: the system dialog itself renders only on an installed build.
  result.checks.push('root double press calls shutDownPageContainer(1)');

  const calls = await page.evaluate(() => window.__calls);
  const methods = calls.map(c => c.method);
  assert.ok(methods.includes('textContainerUpgrade'), 'text-only updates used');
  assert.ok(methods.includes('updateImageRawData'), 'countdown image uploaded');
  assert.ok(calls.filter(c => c.method === 'rebuildPageContainer' || c.method === 'createStartUpPageContainer').every(c =>
    c.data.textObject.filter(t => t.isEventCapture === 1).length === 1), 'exactly one capture container on every page');
  assert.ok(calls.filter(c => c.method === 'updateImageRawData').every(c => c.data.bytes === REST_DIGITS.width * REST_DIGITS.height), 'Gray8 image of the container size');
  assert.deepEqual(errors, [], 'no page errors');
  const external = [...new Set(requests.filter(url => !isLocal(url)))];
  assert.deepEqual(external, [], 'no external requests');
  result.calls = methods.reduce((counts, m) => ({ ...counts, [m]: (counts[m] ?? 0) + 1 }), {});
  result.result = 'PASS';
  console.log(`Simulator check PASS: ${result.screenshots.length} screenshots in store/screenshots/; SDK calls ${JSON.stringify(result.calls)}`);
} catch (error) {
  result.error = String(error?.stack ?? error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(`${local}simulator-result.json`, JSON.stringify(result, null, 2));
  await browser?.close().catch(() => {});
  sim.kill();
  await new Promise(resolve => server.httpServer.close(resolve));
  await wait(500);
  await rm(webviewData, { recursive: true, force: true }).catch(() => {});
}
