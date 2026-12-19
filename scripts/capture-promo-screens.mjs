// Record the remaining phone screens for the promo with synthetic demo data: the workout log (shot 01), the Week
// calendar (shot 06) and the Settings backup area (shot 07). Run from a tree built at the release commit:
//   npm run build
//   node scripts/capture-promo-screens.mjs <output folder>
// The output folder is outside the repo's tracked files (use .local/). Each clip is a 390x844 CSS-pixel
// phone recording; the assembly script scales it. Traffic stays on 127.0.0.1: any other request is aborted.
import assert from 'node:assert/strict';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices, expect } from '@playwright/test';
import { preview } from 'vite';
import { isLocal, proxySettings } from './browser-route.mjs';
import { demoData, portStorage } from './demo-data.mjs';

const outDir = process.argv[2];
assert.ok(outDir, 'Pass an output folder, for example .local/video-promo/capture');
const root = new URL('../', import.meta.url);
const port = 5195;
const origin = 'http://127.0.0.1:' + port;
const viewport = { width: 390, height: 844 };
const today = new Date(2026, 11, 19); // The same demo "today" as the tennis capture.
const errors = [];

await mkdir(path.resolve(outDir, 'raw'), { recursive: true });
const server = await preview({
  root: fileURLToPath(root), preview: { host: '127.0.0.1', port, strictPort: true }, logLevel: 'warn',
});
const proxy = proxySettings();
const browser = await chromium.launch({
  channel: 'msedge', headless: true,
  ...(proxy && { proxy: { server: proxy.server, bypass: proxy.bypass } }),
});

// One recorded context per clip, so each WebM starts at its own first frame.
async function record(name, script) {
  const context = await browser.newContext({
    viewport, screen: viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    userAgent: devices['Pixel 7'].userAgent, colorScheme: 'dark', serviceWorkers: 'block',
    recordVideo: { dir: path.resolve(outDir, 'raw'), size: viewport },
  });
  await context.addInitScript(({ origin, entries }) => {
    if (location.origin !== origin) return;
    for (const [key, value] of Object.entries(entries)) if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }, { origin, entries: portStorage(demoData(today), { mode: 'dark', style: 'mono' }) });
  // Block everything that is not the local page: no thumbnails or fonts from outside, no account traffic.
  await context.route(url => !isLocal(url.toString()), route => route.abort());
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(name + ': ' + error.message));
  const video = page.video();
  const stills = async (label) => page.screenshot({ path: path.resolve(outDir, name + '-' + label + '.png') });
  await script(page, stills);
  await context.close();
  await rename(await video.path(), path.resolve(outDir, name + '.webm'));
}

const smooth = (page, top) => page.evaluate(top => window.scrollBy({ top, behavior: 'smooth' }), top);

try {
  // 01: Monday's Legs session, already logged: the "notebook" replaced by the app.
  await record('01-workout-log', async (page, still) => {
    await page.goto(origin + '/?browser=1#/day/mon?date=2026-12-14');
    await expect(page.locator('.ex-card').first()).toBeVisible();
    await page.waitForTimeout(1200);
    await still('top');
    await smooth(page, 360);
    await page.waitForTimeout(1400);
    await page.locator('.ex-card').first().tap();
    await page.waitForTimeout(1600);
    await still('lift');
    await smooth(page, 300);
    await page.waitForTimeout(1600);
  });

  // 06: the Week calendar. The progress graph comes from the existing long-history stills.
  await record('06-week', async (page, still) => {
    await page.goto(origin + '/?browser=1#/');
    await expect(page.locator('#nav')).toBeVisible();
    await page.waitForTimeout(1500);
    await still('week');
    await page.getByRole('link', { name: 'Previous week' }).tap();
    await page.waitForTimeout(1100);
    await page.getByRole('link', { name: 'Previous week' }).tap();
    await page.waitForTimeout(1500);
  });

  // 07: Settings, down to Backup (CSV, full backup, restore).
  await record('07-export-backup', async (page, still) => {
    await page.goto(origin + '/?browser=1#/');
    await page.locator('#nav').getByText('Settings', { exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Backup' })).toBeVisible();
    await page.waitForTimeout(900);
    await page.getByRole('heading', { name: 'Backup' }).evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    await page.waitForTimeout(1600);
    await still('backup');
    await page.getByRole('button', { name: 'Copy backup' }).tap().catch(() => {});
    await page.waitForTimeout(1600);
    await still('backup-copied');
  });

  assert.deepEqual(errors, []);
  await writeFile(path.resolve(outDir, 'promo-screens.json'), JSON.stringify({
    source: 'synthetic demo fixture', today: '2026-12-19', clips: ['01-workout-log', '06-week', '07-export-backup'],
  }, null, 2) + '\n');
  console.log('Captured 3 clips into ' + path.resolve(outDir));
} finally {
  await browser.close();
  server.httpServer.closeAllConnections();
  await new Promise(resolve => server.httpServer.close(resolve));
}
