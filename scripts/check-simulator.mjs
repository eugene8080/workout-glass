// Glasses check of the built app in the Even Hub simulator, with synthetic data only.
//
// Restores an invented backup through the phone page (into the simulator's real SDK storage), then runs a
// workout from the glasses alone through the simulator's automation API, the same gestures as the G2
// touchpads: on a rest day swipe to pick a saved workout and press to use it today; press = set done and
// rest; press during a rest = skip it; press on a timed hold = countdown that ticks the set; swipe = other
// exercise; press at the end = finish the gym; double press = shutDownPageContainer(1).
// Every screenshot is checked for nothing lit in the right 8 px and in the central exclusion zone, and is
// saved to store/screenshots/ for the store listing.
// Usage: npm run test:simulator
import { build } from 'vite';
import { readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { demoData } from './demo-data.mjs';
import { framebuffer, input, local, startSimulator, timerCornerBits, until, wait } from './simulator.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shotsDir = fileURLToPath(new URL('../store/screenshots/', import.meta.url));
for (const file of await readdir(shotsDir).catch(() => [])) if (file.endsWith('.png')) await rm(`${shotsDir}${file}`);
await build({ root, logLevel: 'warn' });

// A program with no workout scheduled, so the run starts on the glasses' rest-day picker on any weekday.
const data = demoData(new Date());
data.programText = `Example program. Change anything to suit you.

WORKOUT - Quick full body
- Back squat: 4x5 @ 60kg
- Side plank: 1x5s each
- Bulgarian split squat: 1x8 each @ 10kg

${data.programText.split('\n\n').slice(1).join('\n\n').replace(/^(MONDAY|THURSDAY) - /gm, 'WORKOUT - ')}`;
// The developer's example: last time's back squat was 60, 65, 70 and 80 kg for 5, so today's sets are prefilled
// with those weights (a standard 20 kg bar, plates entered in total, as the phone logs them).
const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
const pad = n => String(n).padStart(2, '0');
const yDate = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
const yDay = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][yesterday.getDay()];
data.sessions[`${yDate}_${yDay}`] = { id: `${yDate}_${yDay}`, date: yDate, dayId: yDay, updatedAt: yesterday.getTime(), plan: { name: 'Squat day', text: 'Back squat: 4x5 @ 60kg', updatedAt: yesterday.getTime() },
  exercises: { 'back-squat': { name: 'Back squat', unit: 'kg', bar: { type: 'standard', weight: 20, perSide: false },
    sets: [60, 65, 70, 80].map(w => ({ side: null, weight: w, plates: w - 20, reps: 5, seconds: null, done: true })) } } };
const backup = JSON.stringify(data);

const result = { generatedAt: new Date().toISOString(), result: 'FAIL', target: 'built app (dist/)', simulator: '0.9.5', screenshots: [], checks: [], syntheticDataOnly: true };
const state = page => page.evaluate(() => {
  const s = window.__wg.state();
  return { panels: s.panels, selection: s.snapshot.selection, timers: s.snapshot.timers, gym: s.snapshot.gym, index: s.target.index };
});
const sim = await startSimulator({ root, outDir: `${root}dist`, path: '/?test=1', shotsDir, result, state });
const { page, shot } = sim;

try {
  await until('app ready', () => page.evaluate(() => !!window.__wg));
  // Seed the synthetic backup through the phone page's own restore flow.
  await page.evaluate(() => { location.hash = '#/settings'; });
  await page.locator('details.help summary', { hasText: 'Restore from pasted text' }).click();
  await page.fill('#import-text', backup);
  await page.locator('[data-action="import-text"]').click();
  await page.locator('.modal [data-ok]').click();
  await page.getByText('Backup restored').waitFor();
  await page.evaluate(() => window.__wg.flush());
  await page.evaluate(() => { location.hash = '#/'; });
  result.checks.push('synthetic backup restored through the phone page into the simulator SDK storage');
  const s = () => state(page);
  const panelsMatch = (i, re) => async () => re.test((await s()).panels[i]);

  // 1. Rest day: the glasses offer the saved workouts; swipe through them, press to use one today.
  await until('rest-day picker', panelsMatch(0, /^WORKOUT GLASS\nRest day/));
  assert.match((await s()).panels[1], /^Quick full body/);
  await shot('pick');
  await input('down');
  await until('second workout', panelsMatch(3, /2 of 4/));
  await input('up');
  await until('first workout again', panelsMatch(3, /1 of 4/));
  await input('click');
  await until('first set of the picked workout', async () => (await s()).selection?.exerciseId === 'back-squat');
  await shot('set');
  result.checks.push('rest day: swipe picks a saved workout, press uses it today');

  // 2. Press: set done, rest timer in the corner, redrawn every second; press again skips it.
  // The set list runs down the left column: '-' done, '/' current, 'o' to come; the gym clock is under the timer.
  const tickAndRest = async (setNumber) => {
    await input('click');
    await until(`rest after set ${setNumber - 1}`, async () => { const x = await s(); return /^REST \d\d:\d\d/.test(x.panels[0]) && x.selection?.setNumber === setNumber; });
  };
  const skip = async () => { await input('click'); await until('rest skipped', async () => (await s()).timers.length === 0); };
  await tickAndRest(2);
  await skip();
  await tickAndRest(3);
  // The developer's example, 4 sets on set 3/4, anchored to the bottom-left corner.
  const resting = await s();
  assert.deepEqual(resting.panels[2].split('\n'), ['', '', '', '- 5 x 60kg', '- 5 x 65kg', '/ 5 x 70kg', 'o 5 x 80kg'], 'set list during the rest');
  assert.match(resting.panels[4], /^Gym \d\d:\d\d$/, 'gym clock under the timer');
  const restA = await shot('rest');
  await wait(1100);
  assert.notEqual(timerCornerBits(restA), timerCornerBits((await framebuffer()).png), 'the countdown redraws each second');
  await skip();
  await tickAndRest(4);
  await skip();
  await input('click');
  await until('last set done', async () => { const x = await s(); return x.selection?.completed && x.selection.setNumber === 4; });
  assert.deepEqual((await s()).panels[2].split('\n').filter(Boolean), ['- 5 x 60kg', '- 5 x 65kg', '- 5 x 70kg', '- 5 x 80kg']);
  result.checks.push('press ticks the set and starts the rest; the countdown redraws each second; press skips the rest; set list "- - / o" during the rest; gym clock under the timer');

  // 3. Press on a finished exercise: next exercise. A timed hold: press starts the countdown, which ticks the set.
  await input('click');
  await until('next exercise', async () => (await s()).selection?.exerciseId === 'side-plank');
  await shot('next-exercise');
  await input('click');
  await until('hold running', panelsMatch(0, /^L HOLD \d\d:\d\d/));
  await shot('hold');
  await until('left hold ticked', async () => (await s()).selection?.side === 'R', 10_000);
  await input('click');
  await until('right hold ticked', async () => { const x = await s(); return x.selection?.side === 'R' && x.selection.completed; }, 10_000);
  result.checks.push('press on a timed hold starts its countdown; the set is ticked when it ends');

  // 4. Swipe to the next exercise, finish it, then finish the gym.
  await input('down');
  await until('swiped to the next exercise', async () => (await s()).selection?.exerciseId === 'bulgarian-split-squat');
  await input('up');
  await until('swiped back', async () => (await s()).selection?.exerciseId === 'side-plank');
  await input('down');
  await until('swiped forward again', async () => (await s()).selection?.exerciseId === 'bulgarian-split-squat');
  await input('click');
  await until('left set', async () => (await s()).selection?.side === 'R');
  await input('click');
  await until('every set done', panelsMatch(3, /^All sets done/));
  await shot('all-done');
  await input('click');
  await until('gym finished', panelsMatch(0, /^GYM DONE/));
  await shot('gym-done');
  result.checks.push('swipe down and up move between exercises; every set done from the glasses; press finishes the gym');

  // 5. The phone page has the workout: the day's sets are saved.
  const saved = await page.evaluate(() => {
    const sessions = Object.values(window.__wg.store.data.sessions).filter(x => x.plan?.name === 'Quick full body');
    return sessions.map(x => Object.values(x.exercises).map(l => l.sets.filter(set => set.done).length));
  });
  assert.deepEqual(saved, [[4, 2, 2]], 'all eight sets saved in the day\'s session');
  result.checks.push('the glasses run is saved as the day\'s workout on the phone');

  // 6. Double press on the root page: the host's exit dialog.
  result.exitCall = await sim.doublePressExits();
  result.checks.push('double press calls shutDownPageContainer(1)');
  await sim.finalChecks();
  result.checks.push('5 text containers, 1 capturing input; text-only updates; no page errors; no external requests');
  result.result = 'PASS';
  console.log(`Simulator check PASS: ${result.screenshots.length} screenshots in store/screenshots/; SDK calls ${JSON.stringify(result.calls)}`);
} catch (error) {
  result.error = String(error?.stack ?? error);
  console.error(error);
  try { result.lastState = await state(page); } catch { /* page gone */ }
  process.exitCode = 1;
} finally {
  await writeFile(`${local}simulator-result.json`, JSON.stringify(result, null, 2));
  await sim.stop();
}
