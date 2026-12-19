// Phone page check: the built app in a 390 px mobile browser, light and dark, in browser-preview mode
// (?browser=1: data in this browser's localStorage, nothing drawn on glasses), with synthetic data only.
// Asserts no page errors, no horizontal overflow, no non-local requests; exercises ticking, the rest timer,
// the glasses selection, backup copy and a refused and an accepted restore. Screenshots go to store/phone/.
// Usage: npm run build && npm run test:phone   (WG_BROWSER_PROXY / WG_EXPECTED_EXIT_IP: see README)
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { blockExternal, isLocal, proxySettings, verifyExit } from './browser-route.mjs';
import { demoData, portStorage } from './demo-data.mjs';

const PORT = 5191;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const shots = fileURLToPath(new URL(process.env.WG_PHONE_SHOTS_URL || '../store/phone/', import.meta.url));
const local = fileURLToPath(new URL('../.local/', import.meta.url));
await mkdir(shots, { recursive: true });
await mkdir(local, { recursive: true });

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = new Date();
const weekday = (target) => { const d = new Date(today); d.setDate(d.getDate() - ((d.getDay() - target + 7) % 7)); return iso(d); };
const MON = weekday(1), THU = weekday(4), SAT = weekday(6);
// A Thursday after today: scheduled, with no synthetic history yet, so ticking starts from a clean log.
const NEXT_THU = (() => { const d = new Date(today); d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7 || 7)); return iso(d); })();
const NEXT_SAT = (() => { const d = new Date(today); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); return iso(d); })();
const data = demoData(today);
export const PAGES = [
  ['week', '#/'],
  ['day', `#/day/thu?date=${THU}`],
  ['exercise-barbell', `#/day/mon/0?date=${MON}`],
  ['exercise-single-leg', `#/day/mon/2?date=${MON}`],
  ['exercise-hold', `#/day/sat/4?date=${SAT}`],
  ['workouts', '#/program'],
  ['progress', '#/progress'],
  ['settings', '#/settings'],
];

const server = await preview({ root: fileURLToPath(new URL('..', import.meta.url)), preview: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'warn' });
const proxy = proxySettings();
const browser = await chromium.launch({ channel: 'msedge', headless: true, ...(proxy ? { proxy: { server: proxy.server, bypass: proxy.bypass } } : {}) });
const result = { generatedAt: new Date().toISOString(), result: 'FAIL', network: '', schemes: {}, checks: [], syntheticDataOnly: true };

async function noOverflow(page, label) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  assert.ok(scroll <= client, `${label}: horizontal overflow ${scroll} > ${client}`);
  // An element past the right edge counts only when no ancestor clips it (a one-line ellipsis is fine).
  const wide = await page.evaluate(() => {
    const width = document.documentElement.clientWidth + 0.5;
    const clipped = e => {
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const o = getComputedStyle(a).overflowX;
        if (o !== 'visible' && a.getBoundingClientRect().right <= width) return true;
      }
      return false;
    };
    return [...document.querySelectorAll('body *')]
      // Content of a closed <details> is not shown, whatever its boxes report.
      .filter(e => e.getClientRects().length && e.getBoundingClientRect().right > width && !clipped(e) && !e.closest('details:not([open]) > :not(summary)'))
      .map(e => `${e.tagName}.${e.className}`).slice(0, 5);
  });
  assert.deepEqual(wide, [], `${label}: elements past the right edge`);
}

async function tour(scheme) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: scheme, permissions: ['clipboard-read', 'clipboard-write'] });
  const blocked = [];
  await blockExternal(context, blocked);
  const seed = portStorage(data, { mode: 'auto', style: 'mono' });
  await context.addInitScript(entries => {
    // Seed only an empty store, and never after the 'Delete all data' check (its flag lives for this tab).
    if (!localStorage.getItem('wg:meta') && !sessionStorage.getItem('wg-check-erased')) for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
  }, seed);
  const page = await context.newPage();
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => requests.push(request.url()));
  try {
    await page.goto(`${ORIGIN}/?browser=1&test=1#/`);
    await page.getByRole('heading', { name: /this week/i }).waitFor();
    for (const [name, hash] of PAGES) {
      await page.evaluate(h => { location.hash = h; }, hash);
      await page.waitForTimeout(250);
      await noOverflow(page, `${scheme} ${name}`);
      // Viewport captures: a full-page capture paints the fixed tab bar in the middle of a long page.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${shots}${scheme}-${name}.png` });
    }
    if (scheme === 'light') await interactions(page);
  } catch (error) {
    await page.screenshot({ path: `${local}phone-failure-${scheme}.png`, fullPage: true }).catch(() => {});
    console.error(`${scheme} failed at ${page.url()}; errors: ${errors.join(' | ')}; blocked: ${blocked.join(' | ')}`);
    throw error;
  }
  assert.deepEqual(errors, [], `${scheme}: page errors`);
  const external = [...new Set(requests.filter(url => !isLocal(url)))];
  assert.deepEqual(external, [], `${scheme}: non-local requests`);
  assert.deepEqual(blocked, []);
  result.schemes[scheme] = { errors: errors.length, requests: new Set(requests).size, external: 0, overflow: 'none', pages: PAGES.map(([n]) => n) };
  await context.close();
}

async function interactions(page) {
  const state = () => page.evaluate(() => window.__wg.state());
  await page.clock.setFixedTime(new Date(`${NEXT_THU}T12:00:00`));
  // Exercise page: tick a set; the rest timer starts on the phone and on the glasses, which move to the next set.
  await page.evaluate(h => { location.hash = h; }, `#/day/thu/0?date=${NEXT_THU}`);
  await page.locator('[data-action="toggle"][data-i="0"]').click();
  await page.locator('[data-timer="both"] .timer-time').waitFor();
  let s = await state();
  assert.equal(s.snapshot.selection.exerciseId, 'romanian-deadlift');
  assert.equal(s.snapshot.selection.setNumber, 2, 'glasses moved to the next set');
  assert.ok(s.snapshot.timers.some(t => t.restUntil), 'rest published to the glasses');
  assert.ok(s.snapshot.gym && s.snapshot.gym.finishedAt === null, 'first tick started the gym clock');
  assert.match(s.panels[0], /^REST /);
  // 1.1.1: the set list (the ticked set done, the next current, the last to come) and the gym clock line.
  const list = s.panels[2].split('\n').filter(Boolean);
  assert.equal(list.length, 3);
  assert.match(list[0], /^- 8 x [\d.]+kg$/);
  assert.match(list[1], /^\/ 8 x [\d.]+kg$/);
  assert.match(list[2], /^o 8 x [\d.]+kg$/);
  // 1.1.3: the rest timer at the top centre; the gym clock and the workout name top right.
  assert.match(s.panels[4], /^Gym \d\d:\d\d\n.+$/);
  // 1.1.2: the hint at the bottom centre names what a long press does.
  assert.equal(s.action, 'skip');
  assert.equal(s.panels[5].trim(), '[hold] skip rest');
  result.checks.push('tick on the phone: rest timer on the phone and the glasses; glasses on the next set; set list "- / o"; gym clock top right; hint "[hold] skip rest"');
  // Glasses gestures go through the app's real event handler (GlassLoop.handle) with raw Even Hub events.
  const gesture = event => page.evaluate(e => window.__wg.loop.handle(e), event);
  // 1.1.2: a single press logs nothing: the rest keeps running, set 2 stays to do, and the hint flashes.
  assert.equal(await gesture({ sysEvent: {} }), 'press');
  s = await state();
  assert.ok(s.snapshot.timers.some(t => t.restUntil), 'a single press did not skip the rest');
  assert.equal(s.snapshot.selection.setNumber, 2);
  assert.equal(s.flashing, true);
  assert.equal(s.panels[5].trim(), '> [hold] skip rest <');
  await page.locator('[data-action="toggle"][data-i="1"][aria-pressed="false"]').waitFor();
  result.checks.push('glasses single press: nothing logged, the rest keeps running, the hint flashes');
  // A long press (LONG_PRESS_EVENT, then its release) skips that rest; a second one ticks set 2; the phone page follows.
  assert.equal(await gesture({ sysEvent: { eventType: 9 } }), 'hold');
  assert.equal(await gesture({ sysEvent: { eventType: 10 } }), 'release');
  s = await state();
  assert.equal(s.snapshot.timers.length, 0, 'long press skipped the rest');
  assert.equal(s.action, 'done');
  assert.equal(s.panels[5].trim(), '[hold] done');
  assert.equal(await gesture({ sysEvent: { eventType: 'LONG_PRESS_EVENT', eventSource: 2 } }), 'hold');
  assert.equal(await gesture({ sysEvent: { eventType: 'LONG_PRESS_RELEASE_EVENT', eventSource: 2 } }), 'release');
  await page.locator('[data-action="toggle"][data-i="1"][aria-pressed="true"]').waitFor();
  assert.equal((await state()).holds, 2);
  result.checks.push('glasses long press skips the rest, then ticks the next set (also from the ring source); the phone page redraws');
  // Swipe: the phone moves to the next exercise with the glasses.
  await page.evaluate(() => window.__wg.glasses.swipe(1));
  await page.waitForFunction(() => location.hash.includes('/thu/1'));
  result.checks.push('glasses swipe moves the phone to the next exercise');
  // Pain, unit and bar controls.
  await page.locator('[data-action="pain"][data-v="2"]').click();
  await page.locator('#bar-type').waitFor();
  await page.locator('[data-timer="both"] .timer-stop').click().catch(() => {});
  // 1.1.8: the rest written in the workout ("Plank: 3x45s r30") starts after a timed set too (the developer's
  // plank test: "no rest timer between sets was started").
  await page.clock.setFixedTime(new Date(`${NEXT_SAT}T12:00:00`));
  await page.evaluate(h => { location.hash = h; }, `#/day/sat/3?date=${NEXT_SAT}`);
  await page.locator('[data-action="toggle"][data-i="0"]').click();
  await page.locator('[data-timer="both"] .timer-time').waitFor();
  const plank = await state();
  assert.equal(plank.snapshot.selection.exerciseId, 'plank');
  const plankRest = plank.snapshot.timers.find(t => t.restUntil)?.restUntil ?? 0;
  const remaining = plankRest - await page.evaluate(() => Date.now());
  assert.ok(remaining > 20_000 && remaining <= 30_000, `a 30 s rest after the plank set (${remaining} ms)`);
  await page.locator('[data-timer="both"] .timer-stop').click().catch(() => {});
  result.checks.push('a rest written in the workout (r30) starts after a timed plank set');
  // Settings: copy backup; a refused restore changes nothing; a valid restore replaces the data.
  await page.evaluate(() => { location.hash = '#/settings'; });
  await page.locator('[data-action="copy-backup"]').click();
  const backup = await page.locator('#export-text').inputValue();
  assert.ok(JSON.parse(backup).sessions, 'backup text shown');
  await page.locator('details.help summary', { hasText: 'Restore from pasted text' }).click();
  await page.fill('#import-text', '{"programText": "x", "sessions": {"2026-02-31_mon": {}}}');
  await page.locator('[data-action="import-text"]').click();
  await page.getByText('Backup refused. Nothing was changed.').waitFor();
  const before = await page.evaluate(() => Object.keys(window.__wg.store.data.sessions).length);
  assert.ok(before > 10);
  await page.fill('#import-text', backup);
  await page.locator('[data-action="import-text"]').click();
  await page.locator('.modal [data-ok]').click();
  await page.getByText('Backup restored').waitFor();
  assert.equal(await page.evaluate(() => Object.keys(window.__wg.store.data.sessions).length), before);
  await page.evaluate(() => window.__wg.flush());
  result.checks.push('backup copied; an invalid restore is refused with nothing changed; a valid restore replaces the data');
  // Reload: everything came back from storage.
  await page.reload();
  await page.getByRole('heading', { name: 'Settings' }).waitFor();
  assert.equal(await page.evaluate(() => Object.keys(window.__wg.store.data.sessions).length), before);
  result.checks.push('data survives a reload');
  // Delete all data: the button stays off until the typed words match; then everything goes and the app restarts
  // as a first run with the starter plan.
  assert.ok(before > 0, 'there is history to delete');
  await page.locator('details.help summary', { hasText: 'Delete all data' }).click();
  const eraseButton = page.locator('[data-action="erase"]');
  assert.equal(await eraseButton.isDisabled(), true, 'off before anything is typed');
  await page.fill('#erase-confirm', 'delete everything');
  assert.equal(await eraseButton.isDisabled(), true, 'off for the wrong words');
  await page.fill('#erase-confirm', 'DELETE ALL');
  assert.equal(await eraseButton.isDisabled(), false, 'on for DELETE ALL');
  await page.locator('.erase').screenshot({ path: `${local}phone-erase-light.png` });
  await page.evaluate(() => sessionStorage.setItem('wg-check-erased', '1'));
  await Promise.all([page.waitForEvent('load'), eraseButton.click()]);
  await page.waitForFunction(() => !!window.__wg?.store);
  const after = await page.evaluate(() => ({
    sessions: Object.keys(window.__wg.store.data.sessions).length,
    firstRun: window.__wg.store.firstRun,
    program: window.__wg.store.data.programText,
    keys: Object.keys(localStorage).filter(k => k.startsWith('wg:')).sort(),
  }));
  assert.equal(after.sessions, 0, 'no history after the delete');
  assert.equal(after.firstRun, true, 'the restart is a first run');
  assert.match(after.program, /^MONDAY - Legs$/m, 'the starter plan is back');
  assert.ok(!after.keys.some(k => /^wg:\d+:(s:|media|prefs)/.test(k)), `no history, media or prefs records remain: ${after.keys.join(', ')}`);
  result.checks.push('delete all data: the button stays off until DELETE ALL is typed; afterwards no history, the starter plan, a first run');
}

try {
  result.network = await verifyExit(browser, proxy);
  for (const scheme of ['light', 'dark']) await tour(scheme);
  result.result = 'PASS';
  console.log(`Phone check PASS (${result.network}): ${PAGES.length} pages × light and dark in store/phone/; ${result.checks.length} interaction checks`);
} catch (error) {
  result.error = String(error?.stack ?? error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(`${local}phone-result.json`, JSON.stringify(result, null, 2));
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
