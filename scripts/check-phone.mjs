// Phone page check: the built app in a 390 px mobile browser, light and dark, in browser-preview mode.
// Asserts no page errors, no horizontal overflow on any section, no non-local requests, and exercises
// every phone feature. Screenshots go to store/phone/ (synthetic first-run data only).
// Usage: npm run build && npm run test:phone
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { blockExternal, isLocal, proxySettings, verifyExit } from './browser-route.mjs';

const PORT = 5191;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const shots = fileURLToPath(new URL('../store/phone/', import.meta.url));
const local = fileURLToPath(new URL('../.local/', import.meta.url));
await mkdir(shots, { recursive: true });
await mkdir(local, { recursive: true });

const server = await preview({ root: fileURLToPath(new URL('..', import.meta.url)), preview: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'warn' });
const proxy = proxySettings();
const browser = await chromium.launch({ channel: 'msedge', headless: true, ...(proxy ? { proxy: { server: proxy.server, bypass: proxy.bypass } } : {}) });
const result = { generatedAt: new Date().toISOString(), result: 'FAIL', network: '', schemes: {}, checks: [] };

async function noOverflow(page, label) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  assert.ok(scroll <= client, `${label}: horizontal overflow ${scroll} > ${client}`);
  // Also catch a single element sticking out past the viewport even when overflow is hidden.
  const wide = await page.evaluate(() => [...document.querySelectorAll('body *')]
    .filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5 && e.getClientRects().length)
    .map(e => `${e.tagName}.${e.className}`).slice(0, 5));
  assert.deepEqual(wide, [], `${label}: elements past the right edge`);
}

const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('workoutglass.data')));

async function tour(scheme) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: scheme, permissions: ['clipboard-read', 'clipboard-write'] });
  const blocked = [];
  await blockExternal(context, blocked);
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => requests.push(request.url()));
  try {
    await steps(page, scheme);
  } catch (error) {
    await page.screenshot({ path: `${local}/phone-failure-${scheme}.png`, fullPage: true }).catch(() => {});
    console.error(`${scheme} failed at ${page.url()}; errors: ${errors.join(' | ')}; blocked: ${blocked.join(' | ')}`);
    console.error((await page.locator('body').innerText().catch(() => '')).slice(0, 800));
    throw error;
  }
  assert.deepEqual(errors, [], `${scheme}: page errors`);
  const external = [...new Set(requests.filter(url => !isLocal(url)))];
  assert.deepEqual(external, [], `${scheme}: non-local requests`);
  assert.deepEqual(blocked, []);
  result.schemes[scheme] = { errors, requests: [...new Set(requests)].length, overflow: 'none' };
  await context.close();
}

async function steps(page, scheme) {
  await page.goto(`${ORIGIN}/?browser=1&test=1#today`);
  await page.getByRole('heading', { name: 'Start a workout' }).waitFor();

  for (const tab of ['today', 'routines', 'plan', 'history', 'settings']) {
    await page.click(`[data-tab="${tab}"]`);
    await page.waitForTimeout(100);
    await noOverflow(page, `${scheme} ${tab}`);
    await page.screenshot({ path: `${shots}/${scheme}-${tab}.png`, fullPage: true });
  }

  if (scheme === 'light') {
    // Today: start, set done, rest, skip, end and save.
    await page.click('[data-tab="today"]');
    await page.click('#start-workout');
    await page.getByText('Exercise 1 of 5').waitFor();
    await page.click('#set-done');
    await page.locator('#rest-clock').waitFor();
    await noOverflow(page, 'workout rest');
    await page.screenshot({ path: `${shots}/light-workout-rest.png`, fullPage: true });
    await page.click('#skip-rest');
    await page.getByText(/GO/).first().waitFor();
    await page.getByRole('button', { name: 'End workout' }).click();
    await page.getByRole('button', { name: 'End workout' }).last().click();
    await page.getByRole('heading', { name: 'Workout saved' }).waitFor();
    assert.equal((await stored(page)).history.length, 1);
    await page.getByRole('button', { name: 'Done' }).click();
    result.checks.push('start, set done, rest, skip and end a workout on the phone');

    // History: edit a logged set; the change is saved.
    await page.click('[data-tab="history"]');
    await page.locator('details.session summary').first().click();
    const reps = page.locator('.set-row input').first();
    await reps.fill('12');
    await reps.press('Enter');
    await reps.blur();
    await page.getByText('Saved', { exact: true }).first().waitFor();
    assert.equal((await stored(page)).history[0].sets[0].reps, 12);
    await page.screenshot({ path: `${shots}/light-history-edit.png`, fullPage: true });
    result.checks.push('edit reps of a logged set in history');

    // Routines: add a starter copy, edit with a validation error, then save; reorder; delete.
    await page.click('[data-tab="routines"]');
    await page.getByRole('button', { name: 'Add a copy of Quick 20' }).click();
    assert.equal((await stored(page)).routines.length, 3);
    await page.getByRole('button', { name: 'Edit Quick 20' }).click();
    await page.fill('#routine-name', '<img src=x onerror=alert(1)>');
    await page.locator('fieldset.exercise input[type="number"]').first().fill('0');
    await page.click('#save-routine');
    await page.getByText(/Exercise 1: sets/).waitFor();
    await page.locator('fieldset.exercise input[type="number"]').first().fill('3');
    await page.getByRole('button', { name: 'Add exercise' }).click();
    await noOverflow(page, 'routine editor');
    await page.screenshot({ path: `${shots}/light-routine-editor.png`, fullPage: true });
    await page.click('#save-routine');
    await page.getByRole('heading', { name: '<img src=x onerror=alert(1)>' }).waitFor();
    assert.equal(await page.locator('main img').count(), 0, 'routine names render as text');
    assert.equal((await stored(page)).routines[2].exercises.length, 6);
    await page.getByRole('button', { name: 'Move <img src=x onerror=alert(1)> up' }).click();
    assert.equal((await stored(page)).routines[1].name, '<img src=x onerror=alert(1)>');
    await page.locator('[data-routine]').nth(1).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Delete routine' }).click();
    assert.equal((await stored(page)).routines.length, 2);
    result.checks.push('add starter copy, validate, edit, reorder and delete routines; names render as text');

    // Paste a routine: read, review the assumptions in the editor, save.
    await page.fill('#paste-text', 'Upper body\nBench press: 3x8 @ 40kg, rest 2 min\nPull-ups 3 sets of 6\nLunges: 3x10 each side @ 10kg\nPlank: 2 x 45 seconds\nFarmer carry');
    await page.click('#read-paste');
    await page.getByText('Read from your text. Check these before saving:').waitFor();
    await noOverflow(page, 'pasted routine editor');
    await page.screenshot({ path: `${shots}/light-paste-review.png`, fullPage: true });
    await page.click('#save-routine');
    const pasted = (await stored(page)).routines.at(-1);
    assert.equal(pasted.name, 'Upper body');
    assert.deepEqual(pasted.exercises.map(e => [e.name, e.sets, e.target, e.weight, e.eachSide]),
      [['Bench press', 3, 8, 40, false], ['Pull-ups', 3, 6, null, false], ['Lunges', 3, 10, 10, true], ['Plank', 2, 45, null, false], ['Farmer carry', 3, 10, null, false]]);
    result.checks.push('paste a routine as text, review the assumptions, save');

    // Plan: assign Tuesday.
    await page.click('[data-tab="plan"]');
    const firstId = (await stored(page)).routines[0].id;
    await page.selectOption('[data-day="1"]', firstId);
    assert.equal((await stored(page)).plan[1], firstId);
    result.checks.push('assign a routine to a weekday');

    // Settings: target and backup export, a refused import, then a valid restore.
    await page.click('[data-tab="settings"]');
    await page.fill('#weekly-target', '4');
    await page.locator('#weekly-target').blur();
    assert.equal((await stored(page)).settings.weeklyTarget, 4);
    await page.click('#copy-backup');
    await page.locator('#backup-output').waitFor();
    const backup = await page.locator('#backup-output').inputValue();
    assert.equal(JSON.parse(backup).app, 'workout-glass');
    const before = JSON.stringify(await stored(page));
    const broken = JSON.parse(backup);
    broken.data.routines[0].exercises[0].rest = -5;
    await page.fill('#import-text', JSON.stringify(broken));
    await page.click('#check-import');
    await page.getByText('This backup cannot be used. Nothing was changed.').waitFor();
    assert.equal(JSON.stringify(await stored(page)), before, 'refused import leaves data unchanged');
    await noOverflow(page, 'import problems');
    await page.screenshot({ path: `${shots}/light-import-refused.png`, fullPage: true });
    const restored = JSON.parse(backup);
    restored.data.routines[0].name = 'Restored routine';
    await page.fill('#import-text', JSON.stringify(restored));
    await page.click('#check-import');
    await page.click('#confirm-import');
    await page.getByText('Backup restored.').waitFor();
    assert.equal((await stored(page)).routines[0].name, 'Restored routine');
    result.checks.push('settings saved; backup copy; invalid import refused without data loss; valid import restored');

    // A reload keeps everything (browser preview uses localStorage under the same keys).
    await page.reload();
    await page.click('[data-tab="routines"]');
    await page.getByRole('heading', { name: 'Restored routine' }).waitFor();
    result.checks.push('data persists across reload');
  }
}

try {
  result.network = await verifyExit(browser, proxy);
  for (const scheme of ['light', 'dark']) await tour(scheme);
  result.result = 'PASS';
  console.log(`Phone check PASS (${result.network}); light and dark at 390 px, no page errors, no overflow, no external requests.`);
  console.log(result.checks.map(c => `  - ${c}`).join('\n'));
} catch (error) {
  result.error = String(error?.stack ?? error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(`${local}/phone-result.json`, JSON.stringify(result, null, 2));
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
