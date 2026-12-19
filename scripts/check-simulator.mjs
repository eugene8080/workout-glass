// Glasses check of the built app in the Even Hub simulator, with synthetic data only.
//
// Restores an invented backup through the phone page (into the simulator's real SDK storage), then runs a
// workout from the glasses alone through the simulator's automation API, the same gestures as the G2
// touchpads (1.1.2, "hold only"): on a rest day swipe to pick a saved workout and long-press to use it today;
// long press = set done and rest; during a rest = skip it; on a timed hold = countdown that ticks the set;
// on a finished exercise = next exercise; at the end = finish the gym. A single press logs nothing: it only
// flashes the hint at the bottom centre, brighter, with the words on the same pixels. Swipe = other exercise;
// double press = shutDownPageContainer(1). The hint text is checked before every long press.
// Every screenshot is checked for nothing lit in the right 8 px and in the central exclusion zone, and (1.1.3)
// for a timer centred on x 288 at the top, or nothing at all lit there when no timer is shown. Each is
// saved to store/screenshots/ for the store listing.
// Usage: npm run test:simulator
import { build } from 'vite';
import { readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { demoData } from './demo-data.mjs';
import { getTextWidth } from '@evenrealities/pretext';
import { framebuffer, ink, input, local, longPress, startSimulator, timerCornerBits, until, wait } from './simulator.mjs';
import { HINT_BRIGHTNESS, HINT_LINE, HINT_PANEL, TIMER_PANEL, TOP_RIGHT_PANEL } from '../src/glass/layout.ts';
import { hintLine } from '../src/glass/panels.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const shotsDir = fileURLToPath(new URL(process.env.WG_SIM_SHOTS_URL || '../store/screenshots/', import.meta.url));
for (const file of await readdir(shotsDir).catch(() => [])) if (file.endsWith('.png')) await rm(`${shotsDir}${file}`);
await build({ root, logLevel: 'warn' });

// A program with no workout scheduled, so the run starts on the glasses' rest-day picker on any weekday.
const data = demoData(new Date());
data.programText = `Example program. Change anything to suit you.

WORKOUT - Quick full body
- Back squat: 4x5 @ 60kg
- Side plank: 1x5s each
- Bulgarian split squat: 1x8 each @ 10kg

${data.programText.split('\n\n').slice(1).join('\n\n').replace(/^(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY) - /gm, 'WORKOUT - ')}`;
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
  return { panels: s.panels, selection: s.snapshot.selection, timers: s.snapshot.timers, gym: s.snapshot.gym, index: s.target.index,
    holds: s.holds, flashing: s.flashing, action: s.action };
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

  // 1.1.2 "hold only": a long press acts, a single press only flashes the hint at the bottom centre.
  const hintIs = async words => { const x = await s(); assert.equal(x.panels[HINT_PANEL].trim(), words, `hint "${words}"`); assert.equal(x.action === null, words === ''); };
  const holdTo = async (label, done, timeout) => { const before = (await s()).holds; await longPress(); await until(label, done, timeout); assert.equal((await s()).holds, before + 1, 'one action per long press'); };
  /**
   * A single press: nothing is logged (the state the probe reads does not change), the hint flashes at full
   * brightness with its marks, and the hint words stay on exactly the same pixels. Returns the flash frame.
   */
  const pressOnlyFlashes = async (label) => {
    const before = await s();
    await wait(1300); // let the last write land, so the rest frame below is current
    const rest = (await framebuffer()).png;
    const words = before.panels[HINT_PANEL].trim();
    const colorsFrom = await page.evaluate(() => window.__calls.length);
    const restHint = ink(rest, HINT_LINE).count;
    await input('click');
    await until(`${label}: hint flashing`, async () => (await s()).flashing, 3000);
    const during = await s();
    assert.equal(during.panels[HINT_PANEL].trim(), `> ${words} <`);
    // The flash is drawn at the next allowed write (within a second) and stays at least a second: catch it.
    let flash = null, buffer = null;
    await until(`${label}: flash drawn`, async () => {
      const frame = await framebuffer();
      if (ink(frame.png, HINT_LINE).count <= restHint) return false;
      flash = frame.png; buffer = frame.buffer;
      return true;
    }, 3000);
    const after = await s();
    assert.equal(after.holds, before.holds, `${label}: a single press is not a long press`);
    assert.deepEqual([after.selection, after.gym, after.timers.map(t => t.key)], [before.selection, before.gym, before.timers.map(t => t.key)], `${label}: a single press logged nothing`);
    assert.ok((await sim.textColors(11, colorsFrom)).includes(HINT_BRIGHTNESS.flash), `${label}: the hint was sent at full brightness`);
    // The words: the same lit pixels at rest and flashing (nothing moved), and brighter when flashing.
    const line = hintLine(words, false);
    const x = HINT_LINE.x + getTextWidth(line) - getTextWidth(words);
    const box = { x, y: HINT_LINE.y, width: getTextWidth(words), height: HINT_LINE.height };
    const a = ink(rest, box), b = ink(flash, box);
    assert.ok(a.count > 50, `${label}: the hint is visible at rest (${a.count} px)`);
    assert.deepEqual([...b.lit].sort(), [...a.lit].sort(), `${label}: the hint words did not move`);
    assert.ok(b.max > a.max, `${label}: brighter when flashing (alpha ${a.max} -> ${b.max})`);
    assert.ok(ink(flash, HINT_LINE).count > a.count, `${label}: the flash marks are drawn`);
    result.flash ??= { label, restAlpha: a.max, flashAlpha: b.max, wordsPixels: a.count };
    await until(`${label}: flash over`, async () => !(await s()).flashing, 3000);
    return buffer;
  };

  // 1. Rest day: the display starts clear. Swipe to browse workouts, then long-press to use one today.
  await until('title-only idle display', async () => (await s()).panels.join('|') === '||||WORKOUT GLASS|');
  await input('down');
  await until('rest-day picker', panelsMatch(TOP_RIGHT_PANEL, /^WORKOUT GLASS\nRest day/));
  assert.match((await s()).panels[1], /^Quick full body/);
  await hintIs('[hold] use workout');
  await shot('pick');
  await writeFile(`${local}sim-flash-pick.png`, await pressOnlyFlashes('rest-day picker'));
  assert.match((await s()).panels[TOP_RIGHT_PANEL], /^WORKOUT GLASS\nRest day/, 'still on the picker after a single press');
  await input('down');
  await until('second workout', panelsMatch(3, /2 of 5/));
  await input('up');
  await until('first workout again', panelsMatch(3, /1 of 5/));
  await holdTo('first set of the picked workout', async () => (await s()).selection?.exerciseId === 'back-squat');
  await hintIs('[hold] done');
  await shot('set');
  result.checks.push('rest day: hint "[hold] use workout"; a single press only flashes it; swipe picks a saved workout; a long press uses it today');

  const date = await page.evaluate(() => window.__wg.state().target.date);
  const dayId = await page.evaluate(() => window.__wg.state().target.dayId);
  await page.evaluate(hash => { location.hash = hash; }, `#/day/${dayId}/0?date=${date}`);
  const videoStart = await page.evaluate(() => window.__calls.length);
  await page.getByRole('button', { name: 'Play exercise video' }).click();
  const player = page.getByRole('dialog', { name: 'Barbell back squat' });
  await player.getByRole('button', { name: 'Unmute' }).waitFor();
  await until('bundled video on the G2', () => page.evaluate(n =>
    window.__calls.slice(n).filter(call => call.method === 'updateImageRawData').length > 3, videoStart));
  await writeFile(`${shotsDir}exercise-video.png`, (await framebuffer()).buffer);
  const holdsBeforeVideo = (await s()).holds;
  await longPress();
  assert.equal((await s()).holds, holdsBeforeVideo, 'video gestures cannot log a set');
  await player.getByRole('button', { name: 'Unmute' }).click();
  assert.equal(await player.locator('video').evaluate(video => video.muted), false);
  await player.getByRole('button', { name: 'Back to workout' }).click();
  await until('workout display restored', () => page.evaluate(n => window.__calls.slice(n).some(call =>
    call.method === 'rebuildPageContainer' && JSON.stringify(call.data).includes('wg-corner')), videoStart));
  await page.getByRole('button', { name: 'Play exercise video' }).click();
  await player.getByRole('button', { name: 'Unmute' }).waitFor();
  assert.equal(await player.locator('video').evaluate(video => video.muted), true);
  await until('reopened video is playing', () => player.locator('video').evaluate(video => video.currentTime > 0.25));
  const reopen = await page.evaluate(() => window.__calls.length);
  await player.getByRole('button', { name: 'Back to workout' }).click();
  await until('workout display restored again', () => page.evaluate(n => window.__calls.slice(n).some(call =>
    call.method === 'rebuildPageContainer' && JSON.stringify(call.data).includes('wg-corner')), reopen));
  result.checks.push('bundled exercise video draws on the G2, opens muted, blocks set logging, and restores the workout display');

  // 2. Long press: set done, rest timer in the corner, redrawn every second; a long press during the rest skips it.
  // The set list runs down the left column: '-' done, '/' current, 'o' to come; the gym clock is under the timer.
  const tickAndRest = async (setNumber) => {
    await hintIs('[hold] done');
    await holdTo(`rest after set ${setNumber - 1}`, async () => { const x = await s(); return /^REST \d\d:\d\d/.test(x.panels[0]) && x.selection?.setNumber === setNumber; });
  };
  const skip = async () => { await hintIs('[hold] skip rest'); await holdTo('rest skipped', async () => (await s()).timers.length === 0); };
  await tickAndRest(2);
  await skip();
  await tickAndRest(3);
  // The developer's example, 4 sets on set 3/4, anchored to the bottom-left corner; the hint at the bottom centre.
  const resting = await s();
  assert.deepEqual(resting.panels[2].split('\n'), ['', '', '', '- 5 x 60kg', '- 5 x 65kg', '/ 5 x 70kg', 'o 5 x 80kg'], 'set list during the rest');
  // 1.1.3: the rest timer at the top centre; the gym clock moved up to line 1 top right, the workout under it.
  assert.match(resting.panels[TIMER_PANEL], /^REST \d\d:\d\d\nEnd \d\d:\d\d:\d\d$/, 'rest timer and end time at the top centre');
  assert.match(resting.panels[TOP_RIGHT_PANEL], /^Gym \d\d:\d\d\nQuick full body$/, 'gym clock and workout top right');
  await hintIs('[hold] skip rest');
  // A single press during the rest: the rest keeps running, nothing is ticked, the hint flashes.
  await writeFile(`${local}sim-flash-rest.png`, await pressOnlyFlashes('rest'));
  assert.match((await s()).panels[0], /^REST \d\d:\d\d/, 'the rest still runs after a single press');
  const restA = await shot('rest');
  await wait(1100);
  assert.notEqual(timerCornerBits(restA), timerCornerBits((await framebuffer()).png), 'the countdown redraws each second');
  await skip();
  await tickAndRest(4);
  await skip();
  await hintIs('[hold] done');
  await holdTo('last set done', async () => { const x = await s(); return x.selection?.completed && x.selection.setNumber === 4; });
  assert.deepEqual((await s()).panels[2].split('\n').filter(Boolean), ['- 5 x 60kg', '- 5 x 65kg', '- 5 x 70kg', '- 5 x 80kg']);
  result.checks.push('long press ticks the set and starts the rest; the timer is at the top centre (ink centred on x 288) and redraws each second; the gym clock and workout top right; a single press during the rest logs nothing and flashes the hint without moving it; long press skips the rest; set list "- - / o" during the rest');

  // 3. Long press on a finished exercise: next exercise. A timed hold: long press starts the countdown, which ticks the set.
  await hintIs('[hold] next exercise');
  await holdTo('next exercise', async () => (await s()).selection?.exerciseId === 'side-plank');
  await hintIs('[hold] start');
  await shot('next-exercise');
  await holdTo('hold running', panelsMatch(0, /^L ELAPSED \d\d:\d\d/));
  await hintIs('[hold] done');
  await shot('hold');
  await until('left hold ticked', async () => (await s()).selection?.side === 'R', 10_000);
  await hintIs('[hold] start');
  await holdTo('right hold ticked', async () => { const x = await s(); return x.selection?.side === 'R' && x.selection.completed; }, 10_000);
  result.checks.push('hints "[hold] next exercise", "[hold] start", "[hold] done" (during the countdown); long press on a timed hold starts its countdown; the set is ticked when it ends');

  // 4. Swipe to the next exercise, finish it, then finish the gym.
  await input('down');
  await until('swiped to the next exercise', async () => (await s()).selection?.exerciseId === 'bulgarian-split-squat');
  await input('up');
  await until('swiped back', async () => (await s()).selection?.exerciseId === 'side-plank');
  await input('down');
  await until('swiped forward again', async () => (await s()).selection?.exerciseId === 'bulgarian-split-squat');
  await holdTo('left set', async () => (await s()).selection?.side === 'R');

  await hintIs('[hold] done');
  await holdTo('every set done', panelsMatch(3, /^All sets done/));
  await hintIs('[hold] finish gym');
  await shot('all-done');
  await holdTo('gym finished', panelsMatch(0, /^GYM DONE/));
  await hintIs('');
  await shot('gym-done');
  // Nothing left to do: a single press flashes nothing and changes nothing.
  const finished = await s();
  await input('click');
  await wait(1500);
  assert.deepEqual([(await s()).gym, (await s()).panels[HINT_PANEL]], [finished.gym, '']);
  result.checks.push('swipe down and up move between exercises; every set done from the glasses; hint "[hold] finish gym"; long press finishes the gym; no hint afterwards');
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
  await sim.finalChecks(4); // Two video mounts and two returns to workout panels.
  result.checks.push('6 text containers (the hint is the sixth), 1 capturing input; text-only updates; no page errors; no external requests');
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
