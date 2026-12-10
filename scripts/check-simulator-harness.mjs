// Glasses check in the Even Hub simulator, with synthetic data only.
//
// Builds the glasses check page (scripts/harness/: the real src/glass loop, input, panels, native transport
// and writer, driving a small invented workout), opens it in the simulator, and drives it through the
// simulator's automation API with the same gestures as the G2 touchpads:
//   long press = set done and rest; again = skip the rest; swipe down/up = next/previous exercise;
//   long press on a timed hold = countdown that ticks the set; at the end = finish the gym; a single press
//   logs nothing (1.1.2: it only flashes the hint); double press = shutDownPageContainer(1).
// Before the double press it shows the two set-list fold cases of 1.1.4 (fold-one-sided, fold-two-sided).
// For every screenshot it asserts that nothing is lit in the right 8 px (0.2.1 right-edge correction) or in
// the central exclusion zone, and it records the SDK calls the page made.
// Output: .local/simulator/*.png and .local/simulator-result.json.
// Usage: npm run test:simulator
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { decodePng, litPixels } from './png.mjs';
import { isLocal } from './browser-route.mjs';
import { CENTRAL_EXCLUSION, DISPLAY, LINE_HEIGHT, SET_LIST, SET_LIST_LINES, TIMER_BOX, TIMER_RIGHT_INSET, WORKOUT_CORNERS } from '../src/glass/layout.ts';
import { getTextWidth } from '@evenrealities/pretext';
import { checkTopCentre, ink } from './simulator.mjs';

const PORT = 5192, AUTOMATION = 9910, CDP = 9250;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const API = `http://127.0.0.1:${AUTOMATION}`;
const harness = fileURLToPath(new URL('./harness/', import.meta.url));
const local = fileURLToPath(new URL('../.local/', import.meta.url));
const out = `${local}harness-dist`;
const shots = `${local}simulator/`;
await mkdir(shots, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

await build({ root: harness, base: './', configFile: false, logLevel: 'warn', build: { outDir: out, emptyOutDir: true, sourcemap: false } });
const server = await preview({ root: harness, configFile: false, logLevel: 'warn', build: { outDir: out }, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
const require = createRequire(import.meta.url);
const exe = require.resolve(`@evenrealities/sim-${process.platform}-${process.arch}/bin/${process.platform === 'win32' ? 'evenhub-simulator.exe' : 'evenhub-simulator'}`);
const config = `${local}simulator.toml`;
await writeFile(config, '', { flag: 'a' });
const webviewData = `${local}sim-webview2-${Date.now()}`;
// The page only loads 127.0.0.1, and every other request is aborted below. With an approved proxy in
// WG_BROWSER_PROXY, external hosts would go through it; loopback and the simulator's IPC bypass it.
const proxy = process.env.WG_BROWSER_PROXY?.trim();
const browserArgs = [`--remote-debugging-port=${CDP}`, ...(proxy ? [`--proxy-server=${proxy}`, '--proxy-bypass-list=127.0.0.1;localhost;ipc.localhost'] : [])];
const sim = spawn(exe, ['--config', config, `${ORIGIN}/`, '--automation-port', String(AUTOMATION)], {
  cwd: local, stdio: 'ignore',
  env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: webviewData, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: browserArgs.join(' ') },
});

const result = { generatedAt: new Date().toISOString(), result: 'FAIL', target: 'glasses check page (scripts/harness)', simulator: '0.9.5',
  screenshots: [], checks: [], syntheticDataOnly: true };
let browser;

async function until(label, probe, timeout = 30_000) {
  const end = Date.now() + timeout;
  for (;;) {
    try { const value = await probe(); if (value) return value; } catch { /* not ready yet */ }
    if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
    await wait(150);
  }
}

async function input(action) {
  const response = await fetch(`${API}/api/input`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
  assert.ok(response.ok, `input ${action}: ${response.status}`);
}

async function framebuffer() {
  const response = await fetch(`${API}/api/screenshot/glasses`);
  assert.ok(response.ok, 'glasses screenshot');
  const buffer = Buffer.from(await response.arrayBuffer());
  return { buffer, png: decodePng(buffer) };
}

try {
  await until('simulator automation API', async () => (await fetch(`${API}/api/ping`)).ok);
  browser = await until('simulator WebView over CDP', () => chromium.connectOverCDP(`http://127.0.0.1:${CDP}`));
  const page = await until('check page', () => browser.contexts().flatMap(c => c.pages()).find(p => p.url().startsWith(ORIGIN)));
  const errors = [], requests = [], blocked = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => requests.push(request.url()));
  await page.context().route(url => !isLocal(url.toString()), route => { blocked.push(route.request().url()); return route.abort('blockedbyclient'); });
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
        if (message?.method) window.__calls.push({ at: Date.now(), method: message.method, data: message.data });
        return original(name, ...args);
      };
    };
    hook();
  });
  await page.reload();
  await until('check page ready', () => page.evaluate(() => !!window.__wg && window.__wg.state().acks > 0));
  const state = () => page.evaluate(() => window.__wg.state());
  /**
   * Let the display catch up: the writer sends at most once a second and only when the text changed, so wait
   * for the next acknowledged write or 1.5 s, whichever comes first (a screen that no longer changes, such
   * as GYM DONE, gets no further write).
   */
  const drawn = async () => {
    const before = (await state()).acks;
    const end = Date.now() + 1500;
    while (Date.now() < end && (await state()).acks <= before) await wait(100);
  };

  let shotNumber = 0;
  async function shot(name) {
    await wait(300);
    const { buffer, png } = await framebuffer();
    assert.deepEqual([png.width, png.height], [DISPLAY.width, DISPLAY.height]);
    const lit = litPixels(png);
    assert.ok(lit > 300, `${name}: framebuffer nearly blank (${lit})`);
    const edge = litPixels(png, { x: DISPLAY.width - TIMER_RIGHT_INSET, y: 0, width: TIMER_RIGHT_INSET, height: DISPLAY.height });
    assert.equal(edge, 0, `${name}: ${edge} lit pixels in the right ${TIMER_RIGHT_INSET} px`);
    const centre = litPixels(png, CENTRAL_EXCLUSION);
    assert.equal(centre, 0, `${name}: ${centre} lit pixels in the central exclusion zone`);
    const file = `${String(++shotNumber).padStart(2, '0')}-${name}.png`;
    await writeFile(`${shots}${file}`, buffer);
    result.screenshots.push({ file: `.local/simulator/${file}`, litPixels: lit, state: await state() });
    return png;
  }
  const timerCornerPixels = png => {
    const bytes = [];
    for (let y = TIMER_BOX.y; y < TIMER_BOX.y + TIMER_BOX.height; y++) {
      for (let x = TIMER_BOX.x; x < TIMER_BOX.x + TIMER_BOX.width; x++) bytes.push(png.data[(y * png.width + x) * 4 + 3] > 0 ? 1 : 0);
    }
    return bytes.join('');
  };

  /** A long press as the docs describe it: LONG_PRESS_EVENT while the finger is down, then the release. */
  const longPress = async () => { await input('long_press'); await wait(300); await input('long_press_release'); };

  // 1. First frame: one startup page with one text container per panel, exactly one of them capturing input.
  const first = await page.evaluate(() => window.__calls.find(c => c.method === 'createStartUpPageContainer' || c.method === 'rebuildPageContainer'));
  assert.ok(first, 'a page was mounted');
  assert.equal(first.data.textObject.length, WORKOUT_CORNERS.length);
  assert.equal(first.data.textObject.filter(t => t.isEventCapture === 1).length, 1);
  await shot('set');
  result.checks.push(`page mounted: ${WORKOUT_CORNERS.length} text containers, 1 capturing input; nothing lit in the right 8 px or the centre`);

  // 2. A single press logs nothing; a long press: set done; the rest timer counts down in the timer corner, once a second.
  await input('click');
  await wait(1500);
  assert.equal((await state()).presses, 0, 'a single press is not an action');
  assert.equal((await state()).sets[0][0], false, 'a single press ticked nothing');
  await longPress();
  await until('set ticked and rest running', async () => { const s = await state(); return s.sets[0][0] && s.snapshot.timers.some(t => t.restUntil); });
  await drawn();
  const restA = await shot('rest');
  // 1.1.3: the timer is centred at the top, and the long exercise name, cut with an ellipsis, ends before it:
  // on the framebuffer there is ink on both sides and the two columns at the timer's left edge are dark.
  checkTopCentre(restA, true, 'rest');
  const band = { y: TIMER_BOX.y, height: TIMER_BOX.height };
  assert.ok(ink(restA, { x: 8, width: TIMER_BOX.x - 8, ...band }).count > 100, 'the exercise name is drawn');
  assert.equal(ink(restA, { x: TIMER_BOX.x, width: 2, ...band }).count, 0, 'nothing touches the timer box edge');
  const name = (await state()).snapshot.selection.name;
  assert.ok(getTextWidth(name) > TIMER_BOX.x - 8, 'the name is long enough to need cutting');
  result.checks.push(`long name "${name}" cut before the top-centre timer; timer ink centred on x 288`);
  await wait(1100);
  const restB = (await framebuffer()).png;
  assert.notEqual(timerCornerPixels(restA), timerCornerPixels(restB), 'the countdown digits change each second');
  result.checks.push('long press ticks the set and starts the rest; the countdown redraws every second');

  // 3. Press during the rest: skip it.
  await longPress();
  await until('rest skipped', async () => (await state()).snapshot.timers.length === 0);
  result.checks.push('long press during a rest skips it');

  // 4. Swipes: next and previous exercise.
  await input('down');
  await until('next exercise', async () => (await state()).index === 1);
  await input('up');
  await until('previous exercise', async () => (await state()).index === 0);
  await input('down');
  await until('timed hold exercise', async () => (await state()).index === 1);
  await drawn();
  await shot('next-exercise');
  result.checks.push('swipe down and up move to the next and previous exercise');

  // 5. Timed hold: press starts the countdown, which ticks the set by itself.
  await longPress();
  await until('hold running', async () => (await state()).snapshot.timers.some(t => t.holdUntil));
  await drawn();
  await shot('hold');
  await until('hold ticked its set', async () => (await state()).sets[1][0], 8000);
  await longPress();
  await until('right-side hold ticked', async () => (await state()).sets[1][1], 8000);
  result.checks.push('long press on a timed hold starts its countdown; the set is ticked when it ends');

  // 6. The rest of the workout from the glasses alone, then finish.
  await input('down');
  await until('third exercise', async () => (await state()).index === 2);
  await longPress();
  await until('left set', async () => (await state()).sets[2][0]);
  await longPress();
  await until('right set', async () => (await state()).sets[2][1]);
  await input('up'); await input('up');
  await until('back to the first exercise', async () => (await state()).index === 0);
  await longPress();
  await until('every set done', async () => (await state()).allDone, 8000);
  await drawn();
  await shot('all-done');
  await longPress();
  await until('gym finished', async () => (await state()).snapshot.gym?.finishedAt != null);
  await drawn();
  await shot('gym-done');
  result.checks.push('every set completed from glasses input alone; press at the end finishes the gym');

  // 7. 1.1.4: the set-list fold, the brief's two cases. The list fills all 7 line slots, each slot has ink, the
  // fold line is the top one, and nothing enters the clear centre (shot() checks that).
  const FOLD_CASES = {
    'one-sided': ['- 2 done', '- L 10 x 20kg', '- R 10 x 20kg', '/ L 10 x 20kg', 'o R 10 x 20kg', 'o L 10 x 20kg', 'o R 10 x 20kg'],
    'two-sided': ['- 3 done', '- 5 x 70kg', '- 5 x 70kg', '- 5 x 70kg', '/ 5 x 70kg', 'o 5 x 70kg', 'o 5 x 70kg'],
  };
  for (const [name, expected] of Object.entries(FOLD_CASES)) {
    await page.evaluate(n => window.__wg.showFoldCase(n), name);
    await until(`${name} fold drawn`, async () => (await state()).panels[2] === expected.join('\n'));
    await drawn();
    const png = await shot(`fold-${name}`);
    checkTopCentre(png, true, `fold-${name}`);
    for (let line = 0; line < SET_LIST_LINES; line++) {
      const lit = ink(png, { x: SET_LIST.x, y: SET_LIST.y + line * LINE_HEIGHT, width: SET_LIST.width, height: LINE_HEIGHT }).count;
      assert.ok(lit > 20, `fold-${name}: set list line ${line + 1} is drawn (${lit} lit pixels)`);
    }
    result.checks.push(`fold ${name}: ${JSON.stringify(expected)}, all 7 set-list lines drawn, clear centre unlit`);
  }

  // 8. Double press on the root page: shutDownPageContainer(1), the host's exit dialog.
  const before = await page.evaluate(() => window.__calls.length);
  await input('double_click');
  const exitCall = await until('shutDownPageContainer call', () => page.evaluate(n => window.__calls.slice(n).find(c => c.method === 'shutDownPageContainer'), before), 5000);
  const mode = typeof exitCall.data === 'object' && exitCall.data !== null ? exitCall.data.exitMode ?? exitCall.data.mode ?? Object.values(exitCall.data)[0] : exitCall.data;
  assert.equal(Number(mode), 1, `exit mode 1 expected: ${JSON.stringify(exitCall.data)}`);
  result.exitCall = exitCall.data;
  result.checks.push('double press calls shutDownPageContainer(1)');

  const calls = await page.evaluate(() => window.__calls.map(c => c.method));
  result.calls = calls.reduce((counts, m) => ({ ...counts, [m]: (counts[m] ?? 0) + 1 }), {});
  assert.ok((result.calls.textContainerUpgrade ?? 0) > 10, 'text-only updates used');
  assert.ok((result.calls.createStartUpPageContainer ?? 0) + (result.calls.rebuildPageContainer ?? 0) <= 2, 'no remount per tick');
  assert.deepEqual(errors, [], 'no page errors');
  const external = [...new Set([...requests.filter(url => !isLocal(url)), ...blocked])];
  assert.deepEqual(external, [], 'no external requests');
  result.checks.push('no page errors; no external requests');
  result.result = 'PASS';
  console.log(`Simulator check PASS: ${result.screenshots.length} screenshots in .local/simulator/; SDK calls ${JSON.stringify(result.calls)}`);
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
