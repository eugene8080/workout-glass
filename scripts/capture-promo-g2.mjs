// Record the real G2 display for the promo from the official Even Hub simulator, with synthetic data only.
// The sequence: rest-day picker, use the Tennis Leg Day workout (long press), first set, long press to log it and
// start the rest timer, rest countdown. Every frame is the 576x288 framebuffer the simulator gives for the glasses.
//   npm run build
//   node scripts/capture-promo-g2.mjs <output folder>
// Output: frames/NNNN.png (one every ~250 ms), timeline.json (time and step name per input).
import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { demoData } from './demo-data.mjs';
import { framebuffer, longPress, startSimulator, until, wait } from './simulator.mjs';

const outDir = process.argv[2];
assert.ok(outDir, 'Pass an output folder, for example .local/video-promo/capture/g2');
const root = fileURLToPath(new URL('..', import.meta.url));
const frames = path.resolve(outDir, 'frames');
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });
await build({ root, logLevel: 'warn' });

// The invented program has no workout scheduled for today, so the glasses start on the rest-day picker. The
// first saved workout is the tennis leg day from the phone demo, so both halves of the promo match.
const data = demoData(new Date());
data.programText = `Example program. Change anything to suit you.

WORKOUT - Tennis Leg Day
- Goblet squat: 3x8 @ 16kg
- Bulgarian split squat: 3x8 each @ 10kg
- Romanian deadlift: 3x8 @ 40kg
- Standing dumbbell calf raise: 3x12 @ 20kg
- Side plank: 2x30s each
- Stationary bike: 6 min

WORKOUT - Quick full body
- Back squat: 4x5 @ 60kg
- Side plank: 1x5s each
`;
const backup = JSON.stringify(data);

const result = { screenshots: [], checks: [] };
const sim = await startSimulator({ root, outDir: `${root}dist`, path: '/?test=1', shotsDir: path.resolve(outDir, 'shots') + path.sep, result });
const { page } = sim;
const steps = [];
const state = () => page.evaluate(() => { const s = window.__wg.state(); return { panels: s.panels, selection: s.snapshot.selection, timers: s.snapshot.timers, holds: s.holds }; });

try {
  await until('app ready', () => page.evaluate(() => !!window.__wg));
  // Seed through the phone page's own restore flow, as the simulator check does.
  await page.evaluate(() => { location.hash = '#/settings'; });
  await page.locator('details.help summary', { hasText: 'Restore from pasted text' }).click();
  await page.fill('#import-text', backup);
  await page.locator('[data-action="import-text"]').click();
  await page.locator('.modal [data-ok]').click();
  await page.getByText('Backup restored').waitFor();
  await page.evaluate(() => window.__wg.flush());
  await page.evaluate(() => { location.hash = '#/'; });
  await until('rest-day picker', async () => /^WORKOUT GLASS\nRest day/.test((await state()).panels[3] ?? '') || /Rest day/.test((await state()).panels.join('\n')));

  // Frame recorder: poll the framebuffer on a fixed cadence and number the files.
  const started = Date.now();
  let n = 0, recording = true;
  const recorder = (async () => {
    while (recording) {
      const t = Date.now();
      try {
        const { buffer } = await framebuffer();
        await writeFile(path.join(frames, String(n++).padStart(4, '0') + '.png'), buffer);
      } catch { /* a missed frame is fine; the timeline uses file times */ }
      await wait(Math.max(0, 250 - (Date.now() - t)));
    }
  })();
  const mark = step => steps.push({ step, seconds: Number(((Date.now() - started) / 1000).toFixed(2)), frame: n });

  mark('Rest-day picker with Tennis Leg Day');
  await wait(2200);
  const holds = (await state()).holds;
  mark('Long press: use this workout');
  await longPress();
  await until('first set', async () => (await state()).selection?.exerciseId != null && (await state()).holds === holds + 1);
  await wait(2600);
  mark('Long press: log the set and start the rest');
  await longPress();
  await until('rest timer', async () => (await state()).timers.length > 0);
  await wait(6500);
  mark('End of rest capture');
  recording = false;
  await recorder;

  const final = await state();
  assert.ok(final.timers.length > 0, 'the rest timer is running at the end');
  await writeFile(path.resolve(outDir, 'timeline.json'), JSON.stringify({
    source: 'official Even Hub simulator, synthetic demo fixture', display: '576x288 RGBA', frameIntervalMs: 250, frames: n, steps,
  }, null, 2) + '\n');
  console.log('Captured ' + n + ' framebuffer frames into ' + frames);
} finally {
  await sim.stop();
}
