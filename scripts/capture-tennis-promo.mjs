// Record the public phone UI with synthetic data. Pass a saved Gemini reply to keep the two cuts in sync.
// Run npm run build, then node scripts/capture-tennis-promo.mjs [reply.txt].
import assert from 'node:assert/strict';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices, expect } from '@playwright/test';
import { preview } from 'vite';
import { isLocal, proxySettings, verifyExit } from './browser-route.mjs';
import { demoData, portStorage } from './demo-data.mjs';
import { aliasesFor } from '../src/phone/exercise-aliases.js';
import { parseWorkout } from '../src/phone/parser.js';
import { defaultPhoto } from '../src/phone/photos.js';

const root = new URL('../', import.meta.url);
const output = new URL('.local/video-lifestyle/capture/tennis/', root);
const file = name => fileURLToPath(new URL(name, output));
const fixture = new URL('docs/video/tennis-demo-workout.txt', root);
const replyPath = process.argv[2];
const reply = (await readFile(replyPath ?? fixture, 'utf8')).trim();
const workout = parseWorkout(reply);
assert.ok(workout.name && workout.exercises.length > 0, 'The reply must contain a named workout.');
assert.deepEqual(workout.warnings, []);

// Require bundled photos for strength exercises. Cardio may use the app's normal drawing fallback.
const cardio = /^(?:stationary bike|bike|running|run|treadmill|jogging|cardio)\b/i;
const photos = [];
for (const exercise of workout.exercises) {
  const [alias] = aliasesFor(exercise.name);
  const photo = defaultPhoto(alias || exercise.name) || defaultPhoto(exercise.name);
  assert.ok(photo || cardio.test(exercise.name), 'No bundled photo for ' + exercise.name);
  if (photo) {
    await access(new URL('public/' + photo.start, root));
    await access(new URL('public/' + photo.end, root));
  }
  photos.push(photo ?? null);
}
const exerciseIndex = workout.exercises.findIndex((exercise, index) => photos[index] && !cardio.test(exercise.name));
assert.ok(exerciseIndex >= 0, 'Include a photographed lift for the form-video shot.');

await mkdir(output, { recursive: true });
const port = 5194;
const origin = 'http://127.0.0.1:' + port;
const server = await preview({
  root: fileURLToPath(root), preview: { host: '127.0.0.1', port, strictPort: true }, logLevel: 'warn',
});
const proxy = proxySettings();
const viewport = { width: 390, height: 844 };
const steps = [];
const errors = [];
let browser;

try {
  browser = await chromium.launch({
    channel: 'msedge', headless: true,
    ...(proxy && { proxy: { server: proxy.server, bypass: proxy.bypass } }),
  });
  let allowYouTube = false;
  if (proxy) {
    try {
      await verifyExit(browser, proxy);
      allowYouTube = true;
    } catch {
      console.log('Proxy verification failed. External traffic will stay blocked.');
    }
  }
  const context = await browser.newContext({
    viewport, screen: viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    userAgent: devices['Pixel 7'].userAgent,
    colorScheme: 'dark', permissions: ['clipboard-read', 'clipboard-write'],
    serviceWorkers: 'block', recordVideo: { dir: file('raw/'), size: viewport },
  });

  const date = new Date(2026, 11, 19);
  const day = '2026-12-19';
  await context.addInitScript(({ origin, entries }) => {
    if (location.origin !== origin) return;
    for (const [key, value] of Object.entries(entries)) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
  }, { origin, entries: portStorage(demoData(date), { mode: 'dark', style: 'mono' }) });

  let openedUrl;
  await context.route(url => !isLocal(url.toString()), route => {
    const url = new URL(route.request().url());
    const videoSearch = ['www.youtube.com', 'm.youtube.com'].includes(url.hostname) && url.pathname === '/results';
    if (videoSearch) openedUrl ??= url.toString();
    const videoAsset = ['www.youtube.com', 'm.youtube.com', 'i.ytimg.com', 's.ytimg.com', 'www.gstatic.com', 'consent.youtube.com'].includes(url.hostname);
    return allowYouTube && url.protocol === 'https:' && videoAsset ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const video = page.video();
  const started = performance.now();
  const mark = (step, still) => steps.push({ step, seconds: Number(((performance.now() - started) / 1000).toFixed(2)), ...(still && { still }) });
  const still = async (step, name) => {
    mark(step, name);
    await page.screenshot({ path: file(name) });
  };

  await page.goto(origin + '/?browser=1#/program');
  await page.getByText('Create a workout with AI', { exact: true }).tap();
  const prompt = page.getByRole('textbox', { name: 'Editable AI prompt' });
  await expect(prompt).toBeVisible();
  const copy = page.getByRole('button', { name: 'Copy AI prompt', exact: true });
  await copy.scrollIntoViewIfNeeded();
  await still('App prompt and Copy AI prompt button', '03a-copy-prompt.png');
  await copy.tap();
  await expect(page.locator('#toast')).toHaveText('AI prompt copied');
  assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), await prompt.inputValue());
  await still('Copy confirmed; cut to the real Gemini recording here', '03b-prompt-copied.png');
  await page.waitForTimeout(650);

  await page.locator('#nav').getByText('Week', { exact: true }).tap();
  await page.locator('a[href="#/day/sat?date=' + day + '"]:visible').first().tap();
  const plan = page.getByLabel('Paste a workout for this day');
  await expect(plan).toBeVisible();
  await page.evaluate(text => navigator.clipboard.writeText(text), reply);
  await plan.tap();
  await page.keyboard.press('Control+V');
  await expect(plan).toHaveValue(reply);
  const apply = page.getByRole('button', { name: 'Use this workout', exact: true });
  await apply.scrollIntoViewIfNeeded();
  await still('Returned workout pasted, with its preview and Use this workout', '03d-paste-workout.png');
  await apply.tap();
  await expect(page.locator('.plan-name')).toHaveText(workout.name);
  await page.evaluate(() => window.scrollTo(0, 0));
  await still('Named workout applied to the date', '03e-workout-applied.png');

  const cards = page.locator('.ex-card');
  await expect(cards).toHaveCount(workout.exercises.length);
  for (const [index, photo] of photos.entries()) {
    if (!photo) continue;
    const image = cards.nth(index).locator('.ex-thumb img');
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
    await expect(image).toHaveAttribute('src', photo.start);
  }
  // Begin the scroll above the first card. Pause on the cards after their lazy images load.
  await cards.first().evaluate(el => window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + scrollY - 500)));
  mark('Scroll through the real workout cards');
  await page.evaluate(() => window.scrollBy({ top: 460, behavior: 'smooth' }));
  await page.waitForTimeout(650);
  await expect(page.locator('#toast')).toBeHidden();
  await still('Workout gallery with loaded thumbnails', '04a-workout-gallery.png');
  await cards.nth(exerciseIndex).tap();
  await expect(page.getByRole('heading', { name: workout.exercises[exerciseIndex].name, exact: true })).toBeVisible();
  const pair = page.locator('.picture img');
  await expect(pair).toHaveCount(2);
  await expect.poll(() => pair.evaluateAll(images => images.every(image => image.naturalWidth > 0))).toBe(true);
  await still('Lift detail with its start and end photos and YouTube link', '04b-lift-and-youtube-link.png');
  await page.waitForTimeout(2100);

  const youtube = page.getByRole('link', { name: /find a form video on youtube/i });
  const target = new URL(await youtube.getAttribute('href'));
  assert.equal(target.searchParams.get('search_query'), workout.exercises[exerciseIndex].name + ' exercise form');
  const popupPending = context.waitForEvent('page');
  mark('Tap Find a form video on YouTube');
  await youtube.tap();
  const popup = await popupPending;
  let youtubePreview = false;
  if (allowYouTube) {
    try {
      const rejects = popup.getByRole('button', { name: 'Reject all', exact: true });
      await popup.waitForLoadState('domcontentloaded', { timeout: 15000 });
      if (await rejects.isVisible()) await rejects.click();
      await popup.waitForURL(url => ['www.youtube.com', 'm.youtube.com'].includes(url.hostname) && url.pathname === '/results', { timeout: 15000 });
      await expect.poll(() => popup.title()).toContain(workout.exercises[exerciseIndex].name);
      await expect(popup.getByText(/filters/i).first()).toBeAttached({ timeout: 6000 }).catch(() => {});
      await popup.screenshot({ path: file('04c-youtube-popup.png') });
      youtubePreview = true;
    } catch {
      const state = await popup.title().catch(() => '');
      console.log('The signed-out YouTube results did not render. Page title: ' + state);
    }
  }
  await expect.poll(() => openedUrl && new URL(openedUrl).searchParams.get('search_query')).toBe(target.searchParams.get('search_query'));
  assert.deepEqual(errors, []);
  assert.equal(new URL(page.url()).origin, origin);
  await popup.close();
  await page.bringToFront();
  const set = page.getByRole('button', { name: 'Mark set 1 done', exact: true });
  const firstWeight = page.getByRole('spinbutton', { name: 'Weight', exact: true }).first();
  if (await set.count() && await firstWeight.count()) {
    await firstWeight.fill('16');
    await firstWeight.blur();
    await set.tap();
    await expect(set).toHaveAttribute('aria-pressed', 'true');
    await still('Record the first set on the phone', '04d-set-logged.png');
  }
  await context.close();
  // Keep the raw WebM out of the storyboard. The JSON marks cut points for the finished edit.
  await rename(await video.path(), file('phone-tennis-workflow.webm'));
  await writeFile(file('timeline.json'), JSON.stringify({
    version: '1.1.13', source: replyPath ? 'supplied reply' : 'synthetic demo fixture',
    workout: workout.name, loadedPhotoNames: workout.exercises.filter((_, index) => photos[index]).map(exercise => exercise.name),
    youtubeTarget: target.toString(), youtubePreview, steps,
  }, null, 2) + '\n');
  console.log('Captured ' + workout.name + ' with ' + photos.filter(Boolean).length + ' verified photo pairs.');
} finally {
  await browser?.close();
  server.httpServer.closeAllConnections();
  await new Promise(resolve => server.httpServer.close(resolve));
}
