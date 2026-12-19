// Shared Even Hub simulator plumbing for the glasses checks: serve a built page, start the simulator with its
// automation API, connect to its WebView over CDP, record the SDK calls, send gestures and check
// framebuffer screenshots (nothing lit in the right 8 px or in the central exclusion zone).
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { decodePng, litPixels } from './png.mjs';
import { isLocal } from './browser-route.mjs';
import { CENTRAL_EXCLUSION, DISPLAY, TIMER_BOX, TIMER_PANEL, TIMER_RIGHT_INSET, WORKOUT_CORNERS } from '../src/glass/layout.ts';

export const PORT = 5192, AUTOMATION = 9910, CDP = 9250;
export const ORIGIN = `http://127.0.0.1:${PORT}`;
const API = `http://127.0.0.1:${AUTOMATION}`;
export const local = fileURLToPath(new URL('../.local/', import.meta.url));
export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function until(label, probe, timeout = 30_000) {
  const end = Date.now() + timeout;
  for (;;) {
    try { const value = await probe(); if (value) return value; } catch { /* not ready yet */ }
    if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
    await wait(150);
  }
}

export async function input(action) {
  const response = await fetch(`${API}/api/input`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
  assert.ok(response.ok, `input ${action}: ${response.status}`);
}

/** A long press as the docs describe it: LONG_PRESS_EVENT while the finger is down, then the release. */
export async function longPress() {
  await input('long_press');
  await wait(300);
  await input('long_press_release');
}

/**
 * The ink in a rectangle of a framebuffer capture: how many pixels are lit, the brightest alpha (the simulator
 * renders text brightness 0-4 as alpha), and which pixels are lit, as "x,y" strings.
 */
export function ink(png, rect) {
  const lit = new Set();
  let max = 0;
  for (let y = rect.y; y < rect.y + rect.height; y++) for (let x = rect.x; x < rect.x + rect.width; x++) {
    const alpha = png.data[(y * png.width + x) * 4 + 3];
    if (alpha > 0) { lit.add(`${x},${y}`); max = Math.max(max, alpha); }
  }
  return { count: lit.size, max, lit };
}

export async function framebuffer() {
  const response = await fetch(`${API}/api/screenshot/glasses`);
  assert.ok(response.ok, 'glasses screenshot');
  const buffer = Buffer.from(await response.arrayBuffer());
  return { buffer, png: decodePng(buffer) };
}

/** Lit pixels of the timer box (top centre since 1.1.3) as a bit string, to see that the countdown redraws. */
export function timerCornerBits(png) {
  const bits = [];
  for (let y = TIMER_BOX.y; y < TIMER_BOX.y + TIMER_BOX.height; y++) {
    for (let x = TIMER_BOX.x; x < TIMER_BOX.x + TIMER_BOX.width; x++) bits.push(png.data[(y * png.width + x) * 4 + 3] > 0 ? 1 : 0);
  }
  return bits.join('');
}

/**
 * 1.1.3, the top row in a capture: with a timer on screen its ink is centred on x 288 (within 4 px: half a
 * space of padding plus glyph side bearings); with none, nothing at all is lit in the timer box, so neither the
 * exercise name nor the workout name has run into it. Returns the timer ink's centre, or null.
 */
export function checkTopCentre(png, timerShown, label) {
  const top = ink(png, TIMER_BOX);
  if (!timerShown) { assert.equal(top.count, 0, `${label}: ${top.count} lit pixels in the empty top centre`); return null; }
  const xs = [...top.lit].map(point => Number(point.split(',')[0]));
  const mid = (Math.min(...xs) + Math.max(...xs) + 1) / 2;
  assert.ok(Math.abs(mid - DISPLAY.width / 2) <= 4, `${label}: timer centred at x ${mid}, not ${DISPLAY.width / 2}`);
  return mid;
}

/**
 * Serve `outDir`, start the simulator on `path`, and return the connected page and helpers.
 * `result` collects screenshots and checks; `shotsDir` receives the PNGs.
 */
export async function startSimulator({ root, outDir, path = '/', shotsDir, result, state }) {
  await mkdir(shotsDir, { recursive: true });
  const server = await preview({ root, configFile: false, logLevel: 'warn', build: { outDir }, preview: { host: '127.0.0.1', port: PORT, strictPort: true } });
  const require = createRequire(import.meta.url);
  const exe = require.resolve(`@evenrealities/sim-${process.platform}-${process.arch}/bin/${process.platform === 'win32' ? 'evenhub-simulator.exe' : 'evenhub-simulator'}`);
  const config = `${local}simulator.toml`;
  await writeFile(config, '', { flag: 'a' });
  const webviewData = `${local}sim-webview2-${Date.now()}`;
  // The page only loads 127.0.0.1 and every other request is aborted below. With an approved proxy in
  // WG_BROWSER_PROXY, external hosts would go through it; loopback and the simulator's IPC bypass it.
  const proxy = process.env.WG_BROWSER_PROXY?.trim();
  const browserArgs = [`--remote-debugging-port=${CDP}`, ...(proxy ? [`--proxy-server=${proxy}`, '--proxy-bypass-list=127.0.0.1;localhost;ipc.localhost'] : [])];
  const sim = spawn(exe, ['--config', config, `${ORIGIN}${path}`, '--automation-port', String(AUTOMATION)], {
    cwd: local, stdio: 'ignore',
    env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: webviewData, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: browserArgs.join(' ') },
  });
  let browser;
  const stop = async () => {
    await browser?.close().catch(() => {});
    sim.kill();
    await new Promise(resolve => server.httpServer.close(resolve));
    await wait(500);
    await rm(webviewData, { recursive: true, force: true }).catch(() => {});
  };
  await until('simulator automation API', async () => (await fetch(`${API}/api/ping`)).ok);
  browser = await until('simulator WebView over CDP', () => chromium.connectOverCDP(`http://127.0.0.1:${CDP}`));
  const page = await until('page', () => browser.contexts().flatMap(c => c.pages()).find(p => p.url().startsWith(ORIGIN)));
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
        if (message?.method) window.__calls.push({ at: Date.now(), method: message.method, data: message.method === 'setLocalStorage' ? { key: message.data?.key } : message.data });
        return original(name, ...args);
      };
    };
    hook();
  });
  await page.reload();

  let shotNumber = 0;
  async function shot(name) {
    // The display is written at most once a second: let the latest frame reach the glasses first.
    await wait(1300);
    const { buffer, png } = await framebuffer();
    assert.deepEqual([png.width, png.height], [DISPLAY.width, DISPLAY.height]);
    const lit = litPixels(png);
    assert.ok(lit > 300, `${name}: framebuffer nearly blank (${lit})`);
    const edge = litPixels(png, { x: DISPLAY.width - TIMER_RIGHT_INSET, y: 0, width: TIMER_RIGHT_INSET, height: DISPLAY.height });
    assert.equal(edge, 0, `${name}: ${edge} lit pixels in the right ${TIMER_RIGHT_INSET} px`);
    const centre = litPixels(png, CENTRAL_EXCLUSION);
    assert.equal(centre, 0, `${name}: ${centre} lit pixels in the central exclusion zone`);
    const current = state ? await state(page) : undefined;
    const timerMid = current?.panels ? checkTopCentre(png, current.panels[TIMER_PANEL] !== '', name) : undefined;
    const file = `${String(++shotNumber).padStart(2, '0')}-${name}.png`;
    await writeFile(`${shotsDir}${file}`, buffer);
    result.screenshots.push({ file, litPixels: lit, rightEdgeLit: edge, centreLit: centre, timerCentre: timerMid, state: current });
    return png;
  }

  /** Double press: assert the page asks the host for its exit dialog, shutDownPageContainer(1). */
  async function doublePressExits() {
    const before = await page.evaluate(() => window.__calls.length);
    await input('double_click');
    const exitCall = await until('shutDownPageContainer call', () => page.evaluate(n => window.__calls.slice(n).find(c => c.method === 'shutDownPageContainer'), before), 5000);
    const data = exitCall.data;
    const mode = typeof data === 'object' && data !== null ? data.exitMode ?? data.mode ?? Object.values(data)[0] : data;
    assert.equal(Number(mode), 1, `exit mode 1 expected: ${JSON.stringify(data)}`);
    return data;
  }

  /** Brightness levels the page sent for a container in its text updates since call number `from`. */
  async function textColors(containerID, from = 0) {
    return page.evaluate(([id, n]) => window.__calls.slice(n)
      .filter(c => c.method === 'textContainerUpgrade' && (c.data?.containerID ?? c.data?.Container_ID) === id)
      .map(c => c.data?.textColor ?? null), [containerID, from]);
  }

  /** Common end-of-run assertions: text-only updates, no remount per tick, no errors, no external requests. */
  async function finalChecks(additionalLayoutTransitions = 0) {
    const calls = await page.evaluate(() => window.__calls.map(c => c.method));
    const counts = calls.reduce((all, m) => ({ ...all, [m]: (all[m] ?? 0) + 1 }), {});
    result.calls = counts;
    assert.ok((counts.textContainerUpgrade ?? 0) > 10, 'text-only updates used');
    assert.ok((counts.createStartUpPageContainer ?? 0) + (counts.rebuildPageContainer ?? 0) <= 3 + additionalLayoutTransitions, 'no remount per tick');
    const firstPage = await page.evaluate(() => window.__calls.find(c => c.method === 'createStartUpPageContainer' || c.method === 'rebuildPageContainer'));
    assert.equal(firstPage.data.textObject.length, WORKOUT_CORNERS.length, 'one text container per panel');
    assert.equal(firstPage.data.textObject.filter(t => t.isEventCapture === 1).length, 1, 'one input-capture container');
    assert.deepEqual(errors, [], 'no page errors');
    const external = [...new Set([...requests.filter(url => !isLocal(url)), ...blocked])];
    assert.deepEqual(external, [], 'no external requests');
  }

  return { page, shot, stop, doublePressExits, finalChecks, textColors, errors };
}
