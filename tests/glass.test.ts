// Glasses layout, panel text and native containers (src/glass/layout.ts, panels.ts, native.ts).
// Layout tests adapted from Workout Glass 0.2.1 (g2/tests/layout.test.ts); set list tests added in 1.1.1, hint tests in 1.1.2,
// top-centre timer and top-row collision tests in 1.1.3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getTextWidth, measureTextWrap } from '@evenrealities/pretext';
import {
  BOTTOM_RIGHT, CENTRAL_EXCLUSION, CENTRED, DISPLAY, HINT_BRIGHTNESS, HINT_LINE, HINT_PANEL, LINE_HEIGHT, RIGHT_ALIGNED, SET_LIST, SET_LIST_LINES,
  TIMER_BOX, TIMER_PANEL, TIMER_RIGHT_INSET, TOP_LEFT, TOP_RIGHT, TOP_RIGHT_PANEL, WORKOUT_CORNERS,
  assertClearCenter, assertWorkoutLayout, centredNativeText, intersects, rightAlignedNativeText,
} from '../src/glass/layout.ts';
import {
  FLASH_MARK, HINT, SET_LINE_MAX, duration, encodeFrame, hintLine, setLine, setListLines, workoutPanels, type GlassSet, type HintAction, type Selection, type Snapshot,
} from '../src/glass/panels.ts';
import { panels as nativePanels } from '../src/glass/native.ts';

const NOW = Date.UTC(2026, 11, 10, 9, 30, 0);
const kg = (reps: number | null, weight: number | null, done: boolean, side: GlassSet['side'] = null, unit: Exclude<GlassSet['unit'], null> = 'kg'): GlassSet =>
  ({ side, done, reps, seconds: null, weight, unit });
const selection = (over: Partial<Selection> = {}): Selection => ({
  sessionId: '2026-12-10_thu', workout: 'Full body B', exerciseId: 'back-squat', name: 'Back squat',
  setNumber: 3, setCount: 4, side: null, completed: false, kind: 'reps',
  target: { reps: 5, seconds: null, weight: 60, unit: 'kg' }, logged: { reps: 5, seconds: null, weight: 70, unit: 'kg' },
  next: 'Bench press',
  // The developer's example: on set 3 of 4.
  sets: [kg(5, 60, true), kg(5, 65, true), kg(5, 70, false), kg(5, 80, false)], current: 2, ...over,
});
const snapshot = (over: Partial<Snapshot> = {}): Snapshot => ({
  gym: { startedAt: NOW - 754_000, finishedAt: null }, selection: selection(), timers: [], ...over,
});
/** The set list's lines, without the empty lines that anchor it to the bottom. */
const listOf = (panels: string[]): string[] => panels[2].split('\n').filter(Boolean);

/** Every line of every panel fits its box in the firmware font, on one line, within the box's line count. */
function assertFits(panels: string[]): void {
  assert.equal(panels.length, WORKOUT_CORNERS.length);
  panels.forEach((panel, i) => {
    const lines = panel.split('\n');
    assert.ok(lines.length <= Math.floor(WORKOUT_CORNERS[i].height / LINE_HEIGHT), `panel ${i}: ${lines.length} lines`);
    for (const line of lines) {
      assert.ok(getTextWidth(line) <= WORKOUT_CORNERS[i].width, `panel ${i} "${line}" is ${getTextWidth(line)} px`);
      assert.ok(measureTextWrap(line, WORKOUT_CORNERS[i].width).lineCount <= 1, line);
    }
  });
}

test('1.1.3: every countdown, DONE and end time fits the top-centre timer and is centred on x 288', () => {
  const lines = ['DONE', 'L DONE', 'R DONE', 'GYM DONE', 'L REST 01:30', 'R HOLD 00:45', 'R HOLD 59:59', 'R HOLD 100:00'];
  for (let seconds = 1; seconds <= 3600; seconds += 7) for (const prefix of ['REST', 'L REST', 'R REST', 'HOLD', 'L HOLD', 'R HOLD']) lines.push(`${prefix} ${duration(seconds)}`);
  for (let hour = 0; hour < 24; hour++) for (const minute of ['00', '37', '59']) lines.push(`End ${String(hour).padStart(2, '0')}:${minute}:59`);
  const centre = DISPLAY.width / 2;
  for (const line of lines) {
    const padded = centredNativeText(line);
    assert.equal(padded.trimStart(), line);
    assert.ok(getTextWidth(padded) <= TIMER_BOX.width, `${line} runs past the timer box`);
    // Measured in the G2 font: the middle of the line is within half a space (2.5 px) of x 288.
    const left = TIMER_BOX.x + getTextWidth(padded) - getTextWidth(line);
    const mid = left + getTextWidth(line) / 2;
    assert.ok(Math.abs(mid - centre) <= getTextWidth(' ') / 2, `${line}: centred at ${mid}`);
  }
  assert.deepEqual(TIMER_BOX, { x: 220, y: 16, width: 136, height: 54 });
  assert.equal(TIMER_BOX.x + TIMER_BOX.width / 2, centre, 'the box is centred on x 288');
  assert.ok(TIMER_BOX.y + TIMER_BOX.height < CENTRAL_EXCLUSION.y, 'both lines above the clear centre (y < 72)');
  assert.equal(WORKOUT_CORNERS[TIMER_PANEL], TIMER_BOX);
  assert.deepEqual(CENTRED, [TIMER_PANEL]);
  assert.equal(centredNativeText('REST 01:27\n'), `${centredNativeText('REST 01:27')}\n`, 'an empty line stays empty');
  assert.throws(() => centredNativeText('W'.repeat(20)), /exceeds its box/);
  // The right-aligned panels: the gym clock and workout name top right, the bottom-right corner.
  assert.deepEqual(RIGHT_ALIGNED, [3, TOP_RIGHT_PANEL]);
  for (const line of ['Gym 12:34', 'Gym 100:00', 'WORKOUT GLASS', 'Full body B', 'Rest day']) {
    const padded = rightAlignedNativeText(line, TOP_RIGHT.width);
    const slack = TOP_RIGHT.width - getTextWidth(padded);
    assert.ok(slack >= 0 && slack < getTextWidth(' '), `${line}: slack ${slack}`);
  }
  assert.equal(TOP_RIGHT.x + TOP_RIGHT.width, DISPLAY.width - TIMER_RIGHT_INSET);
  assert.throws(() => rightAlignedNativeText('W'.repeat(40)), /exceeds corner/);
});

test('every panel keeps the centre clear, nothing reaches the right 8 px, and panels do not overlap', () => {
  assert.deepEqual(CENTRAL_EXCLUSION, { x: 144, y: 72, width: 288, height: 144 });
  assert.equal(WORKOUT_CORNERS.length, 6);
  for (const rect of WORKOUT_CORNERS) {
    assert.equal(intersects(rect, CENTRAL_EXCLUSION), false);
    assert.ok(rect.x + rect.width <= DISPLAY.width - TIMER_RIGHT_INSET);
  }
  assert.doesNotThrow(() => assertWorkoutLayout());
  // The set list box: the left column from under the top-left lines to the corners' bottom line, 7 lines of 27 px.
  assert.deepEqual(SET_LIST, { x: 8, y: 83, width: 136, height: SET_LIST_LINES * LINE_HEIGHT });
  assert.ok(SET_LIST.y >= TOP_LEFT.y + TOP_LEFT.height, 'below the top-left lines');
  assert.equal(SET_LIST.x + SET_LIST.width, CENTRAL_EXCLUSION.x, 'left of the centre');
  // 1.1.3: the top row is top left | timer (top centre) | top right, side by side, all above the clear centre.
  assert.deepEqual(TOP_LEFT, { x: 8, y: 16, width: 212, height: 54 });
  assert.deepEqual(TOP_RIGHT, { x: 356, y: 16, width: 212, height: 54 });
  assert.equal(TOP_LEFT.x + TOP_LEFT.width, TIMER_BOX.x, 'top left ends where the timer starts');
  assert.equal(TOP_RIGHT.x, TIMER_BOX.x + TIMER_BOX.width, 'top right starts where the timer ends');
  for (const rect of [TOP_LEFT, TIMER_BOX, TOP_RIGHT]) assert.ok(rect.y + rect.height <= CENTRAL_EXCLUSION.y);
  // 1.1.2, the hint: bottom centre, one line on the corners' bottom line, between the set list and the
  // bottom-right corner, below the clear centre.
  assert.deepEqual(HINT_LINE, { x: 144, y: 245, width: 240, height: 27 });
  assert.equal(WORKOUT_CORNERS[HINT_PANEL], HINT_LINE);
  assert.equal(HINT_LINE.y + HINT_LINE.height, BOTTOM_RIGHT.y + BOTTOM_RIGHT.height, 'same bottom line as the corners');
  assert.equal(HINT_LINE.y + HINT_LINE.height, SET_LIST.y + SET_LIST.height);
  assert.ok(HINT_LINE.y >= CENTRAL_EXCLUSION.y + CENTRAL_EXCLUSION.height, 'below the clear centre');
  assert.equal(HINT_LINE.x, SET_LIST.x + SET_LIST.width, 'right of the set list');
  assert.equal(HINT_LINE.x + HINT_LINE.width, BOTTOM_RIGHT.x, 'left of the bottom-right corner');
  for (const rect of [CENTRAL_EXCLUSION, { x: 143, y: 71, width: 2, height: 2 }, { x: 0, y: 0, width: 576, height: 288 }]) {
    assert.throws(() => assertClearCenter([rect]));
  }
  assert.throws(() => assertWorkoutLayout([SET_LIST, { ...SET_LIST, y: SET_LIST.y + 10, height: 20 }]), /overlap/);
  assert.throws(() => assertClearCenter([{ x: 560, y: 0, width: 10, height: 20 }]), /right inset/);
});

test("the developer's example: done sets '-', the current set '/', sets to come 'o'", () => {
  const panels = workoutPanels(snapshot(), NOW);
  assertFits(panels);
  assert.deepEqual(listOf(panels), ['- 5 x 60kg', '- 5 x 65kg', '/ 5 x 70kg', 'o 5 x 80kg']);
  // Anchored bottom-left: 4 sets take the bottom 4 of the 7 line slots, so the last line is level with the
  // bottom-right corner's last line, and the slots under the top-left lines stay empty.
  assert.deepEqual(panels[2].split('\n'), ['', '', '', '- 5 x 60kg', '- 5 x 65kg', '/ 5 x 70kg', 'o 5 x 80kg']);
  assert.equal(SET_LIST.y + SET_LIST.height, BOTTOM_RIGHT.y + BOTTOM_RIGHT.height, 'same bottom line as the bottom-right corner');
  assert.equal(panels[1], 'Back squat\nSet 3/4');
  assert.equal(panels[TOP_RIGHT_PANEL], 'Gym 12:34\nFull body B', 'top right: the gym clock on line 1, the workout on line 2');
  assert.equal(panels[TIMER_PANEL], '', 'no timer: the top centre is empty');
});

test('done sets show what was logged; the current and later sets show the target or prefill', () => {
  // Logged 7 reps at 62.5 on set 1, against a prefill of 5 x 60 for the sets to come.
  const sel = selection({ sets: [kg(7, 62.5, true), kg(5, 60, false), kg(5, 60, false)], current: 1, setNumber: 2, setCount: 3 });
  assert.deepEqual(setListLines(sel), ['- 7 x 62.5kg', '/ 5 x 60kg', 'o 5 x 60kg']);
  // A set with no reps typed yet still shows its weight.
  assert.equal(setLine(kg(null, 40, false), 'reps', true), '/ -- x 40kg');
});

test('during a rest the set just ticked is done and the next set is current', () => {
  const resting = snapshot({
    selection: selection({ sets: [kg(5, 60, true), kg(5, 65, false), kg(5, 65, false)], current: 1, setNumber: 2, setCount: 3 }),
    timers: [{ key: 'both', exerciseId: 'back-squat', name: 'Back squat', setNumber: 1, holdUntil: null, restUntil: NOW + 90_000 }],
  });
  const panels = workoutPanels(resting, NOW);
  assertFits(panels);
  assert.match(panels[0], /^REST 01:30\nEnd /);
  assert.deepEqual(listOf(panels), ['- 5 x 60kg', '/ 5 x 65kg', 'o 5 x 65kg']);
  assert.equal(panels[TOP_RIGHT_PANEL], 'Gym 12:34\nFull body B', 'the gym clock and workout stay visible during the rest');
});

test('one-sided work: one line per side-set in the order done, with L or R after the marker', () => {
  const sel = selection({ side: 'R', sets: [kg(10, 20, true, 'L'), kg(10, 20, false, 'R'), kg(10, 20, false, 'L'), kg(10, 20, false, 'R')], current: 1 });
  assert.deepEqual(setListLines(sel), ['- L 10 x 20kg', '/ R 10 x 20kg', 'o L 10 x 20kg', 'o R 10 x 20kg']);
});

test('timed holds, bodyweight, lb, checklists', () => {
  const hold = (seconds: number, done: boolean, side: GlassSet['side'] = null): GlassSet => ({ side, done, reps: null, seconds, weight: null, unit: 'kg' });
  assert.deepEqual(setListLines(selection({ kind: 'hold', sets: [hold(30, true), hold(30, false), hold(35, false)], current: 1 })),
    ['- 30 s', '/ 30 s', 'o 35 s']);
  assert.deepEqual(setListLines(selection({ kind: 'hold', sets: [hold(30, true, 'L'), hold(30, false, 'R')], current: 1 })), ['- L 30 s', '/ R 30 s']);
  assert.deepEqual(setListLines(selection({ sets: [kg(12, null, true), kg(12, 0, false)], current: 1 })), ['- 12 reps', '/ 12 reps'], 'bodyweight');
  assert.deepEqual(setListLines(selection({ sets: [kg(8, 135, true, null, 'lb'), kg(8, 135, false, null, 'lb')], current: 1 })), ['- 8 x 135lb', '/ 8 x 135lb']);
  assert.deepEqual(setListLines(selection({ kind: 'checklist', sets: [kg(null, null, false)], current: 0 })), ['/ Tick off']);
});

test('too many sets: a window with the current set and the one before, ending "+N more"', () => {
  const many = (n: number, current: number) => selection({ sets: Array.from({ length: n }, (_, i) => kg(5, 60 + i, i < current)), current });
  // 7 sets fit exactly.
  assert.equal(setListLines(many(7, 3)).length, 7);
  assert.ok(!setListLines(many(7, 3)).some(line => line.startsWith('+')));
  // 10 sets, on set 1: the first six, then +4 more.
  assert.deepEqual(setListLines(many(10, 0)), ['/ 5 x 60kg', 'o 5 x 61kg', 'o 5 x 62kg', 'o 5 x 63kg', 'o 5 x 64kg', 'o 5 x 65kg', '+4 more']);
  // On set 5: the set before (4) first.
  assert.deepEqual(setListLines(many(10, 4)).slice(0, 2), ['- 5 x 63kg', '/ 5 x 64kg']);
  // On the last set: the window ends with it.
  const last = setListLines(many(10, 9));
  assert.equal(last.length, SET_LIST_LINES);
  assert.equal(last[5], '/ 5 x 69kg');
  assert.equal(last[6], '+4 more');
  for (let n = 1; n <= 30; n++) for (let c = 0; c < n; c++) {
    const lines = setListLines(many(n, c));
    assert.ok(lines.length <= SET_LIST_LINES);
    assert.ok(lines.some(line => line.startsWith('/')), `${n} sets, current ${c}: current set shown`);
  }
});

test('every realistic line fits the column left of the centre; the unit is dropped only when it must be', () => {
  const dropped: string[] = [];
  const weights = [null, 2.5, 7.5, 10, 16, 20, 42.5, 60, 99.5, 100, 102.5, 135, 225, 315, 405, 999.5];
  for (const unit of ['kg', 'lb'] as const) for (const side of [null, 'L', 'R'] as const) for (const done of [true, false]) {
    for (const current of [true, false]) for (let reps = 1; reps <= 30; reps++) for (const weight of weights) {
      const line = setLine(kg(reps, weight, done, side, unit), 'reps', current);
      assert.ok(getTextWidth(line) <= SET_LINE_MAX, `"${line}" is ${getTextWidth(line)} px, column ${SET_LINE_MAX}`);
      if (weight && !line.endsWith(unit)) {
        dropped.push(line);
        assert.ok(getTextWidth(line + unit) > SET_LINE_MAX, `"${line}" dropped its unit although it fits`);
        assert.ok(side !== null || reps > 12 || weight >= 100, `"${line}": up to 12 reps under 100 keep the unit`);
      }
    }
  }
  for (const seconds of [5, 30, 45, 60, 90, 120, 600, 3600]) for (const side of [null, 'L', 'R'] as const) {
    assert.ok(getTextWidth(setLine({ side, done: false, reps: null, seconds, weight: null, unit: 'kg' }, 'hold', true)) <= SET_LINE_MAX);
  }
  // Light and middle loads always keep the unit, with a side letter too.
  for (const sel of [kg(10, 20, true, 'L'), kg(12, 60, false, 'R')]) assert.match(setLine(sel, 'reps', false), /kg$/, 'one-sided light loads keep the unit');
  assert.ok(dropped.length > 0, 'the heaviest loads do drop the unit');
});

test('rest day pick, no workouts, all sets done, a 1.1.0 snapshot without sets', () => {
  const pick = workoutPanels(snapshot({ selection: null }), NOW, { pick: { name: 'Short session', exercises: 4, position: 2, total: 3 } });
  assertFits(pick);
  assert.deepEqual(pick.map(p => p.split('\n').filter(Boolean)[0]), [undefined, 'Short session', undefined, 'Swipe: change', 'Gym 12:34', undefined]);
  assert.equal(pick[TOP_RIGHT_PANEL], 'Gym 12:34\nRest day');
  assert.equal(workoutPanels(snapshot({ selection: null, gym: null }), NOW, { empty: true })[TOP_RIGHT_PANEL], 'WORKOUT GLASS\nRest day');
  const picking = workoutPanels(snapshot({ selection: null }), NOW, { pick: { name: 'Short session', exercises: 4, position: 2, total: 3 }, hint: 'use' });
  assert.equal(picking[HINT_PANEL].trim(), '[hold] use workout');
  assertFits(workoutPanels(snapshot({ selection: null, gym: null }), NOW, { empty: true }));
  const done = workoutPanels(snapshot({ selection: selection({ completed: true, setNumber: 4, current: 3,
    sets: [kg(5, 60, true), kg(5, 65, true), kg(5, 70, true), kg(5, 80, true)] }) }), NOW, { allDone: true });
  assert.equal(done[3], 'All sets done', 'no "Press: ..." lines any more: the hint says what a long press does');
  assert.ok(!done.some(panel => /Press/.test(panel)));
  assert.ok(listOf(done).every(line => line.startsWith('-')));
  const old = workoutPanels(snapshot({ selection: selection({ sets: undefined, current: undefined }) }), NOW);
  assert.deepEqual(listOf(old), ['5 x 70kg'], 'no set list yet: the selected set, as 1.1.0 showed it');
  const long = workoutPanels(snapshot({ selection: selection({ name: 'Single-leg Romanian deadlift with a long pause', next: 'Another exercise with a very long name' }) }), NOW);
  assertFits(long);
});

test('native containers: six text panels, one input-capture container, right panels right-aligned, hint brightness', () => {
  const content = encodeFrame({ panels: workoutPanels(snapshot(), NOW, { hint: 'done' }), flash: false });
  const containers = nativePanels(content);
  assert.equal(containers.length, 6);
  assert.ok(containers.length <= 8, 'the SDK allows 8 text containers');
  assert.deepEqual(containers.map(c => c.containerID), [2, 7, 8, 9, 10, 11]);
  // The hint is one step dimmer at rest and full brightness while it flashes; the other panels keep the default.
  assert.deepEqual(containers.map(c => c.textColor), [undefined, undefined, undefined, undefined, undefined, HINT_BRIGHTNESS.rest]);
  assert.equal(nativePanels(encodeFrame({ panels: workoutPanels(snapshot(), NOW, { hint: 'done', flash: true }), flash: true }))[HINT_PANEL].textColor, HINT_BRIGHTNESS.flash);
  assert.ok(HINT_BRIGHTNESS.rest < HINT_BRIGHTNESS.flash && HINT_BRIGHTNESS.flash <= 4 && HINT_BRIGHTNESS.rest >= 1);
  assert.equal(containers[HINT_PANEL].content, hintLine(HINT.done, false), 'the hint is drawn as laid out, not re-aligned');
  assert.equal(containers.filter(c => c.isEventCapture === 1).length, 1);
  assert.equal(containers[0].isEventCapture, 1, 'the timer corner captures gestures');
  for (const c of containers) {
    assert.ok(c.xPosition + c.width <= DISPLAY.width - TIMER_RIGHT_INSET);
    assert.ok(new TextEncoder().encode(c.content).length < 900, 'text updates stay below the native byte limit');
  }
  for (const line of containers[TOP_RIGHT_PANEL].content.split('\n')) assert.ok(TOP_RIGHT.width - getTextWidth(line) < getTextWidth(' '), `"${line}" right-aligned`);
  // The timer is centred: both lines' middles within half a space of x 288.
  const timer = nativePanels(encodeFrame({ panels: workoutPanels(snapshot({ timers: [{ key: 'L', exerciseId: 'back-squat', name: 'Back squat',
    setNumber: 1, holdUntil: null, restUntil: NOW + 87_000 }] }), NOW), flash: false }))[TIMER_PANEL];
  assert.equal(timer.content.trim().split('\n').map(l => l.trim()).join('|'), `L REST 01:27|End ${new Date(NOW + 87_000).toLocaleTimeString('en-GB', { hour12: false })}`);
  for (const line of timer.content.split('\n')) {
    const mid = TIMER_BOX.x + getTextWidth(line) - getTextWidth(line.trim()) / 2;
    assert.ok(Math.abs(mid - DISPLAY.width / 2) <= getTextWidth(' ') / 2, `"${line.trim()}" centred at ${mid}`);
  }
  assert.equal(timer.isEventCapture, 1, 'the timer container still captures gestures');
  assert.throws(() => nativePanels('["one"]'), /Invalid native panels/);
  assert.throws(() => nativePanels(JSON.stringify(workoutPanels(snapshot(), NOW))), /Invalid native panels/, 'a bare array has no flash flag');
});

test('the hint per state: what a long press does, and nothing when it does nothing', () => {
  const states: [HintAction, string][] = [['done', '[hold] done'], ['skip', '[hold] skip rest'], ['start', '[hold] start'],
    ['use', '[hold] use workout'], ['next', '[hold] next exercise'], ['finish', '[hold] finish gym']];
  assert.deepEqual(Object.entries(HINT), states);
  for (const [action, words] of states) {
    const panels = workoutPanels(snapshot(), NOW, { hint: action });
    assertFits(panels);
    assert.equal(panels[HINT_PANEL].trim(), words);
    assert.equal(panels[HINT_PANEL].split('\n').length, 1, 'one line');
  }
  assert.equal(workoutPanels(snapshot(), NOW, { hint: null })[HINT_PANEL], '', 'no hint when a long press does nothing');
  assert.equal(workoutPanels(snapshot(), NOW, { hint: null, flash: true })[HINT_PANEL], '', 'a press with nothing to do flashes nothing');
  assert.equal(workoutPanels(snapshot({ selection: null }), NOW, { empty: true })[HINT_PANEL], '');
  // The set list, the corners and the gym line are the same with or without the hint.
  assert.deepEqual(workoutPanels(snapshot(), NOW, { hint: 'done' }).slice(0, 5), workoutPanels(snapshot(), NOW).slice(0, 5));
});

test('the hint is centred at the bottom in the G2 font, and a flash marks it without moving the words', () => {
  const centre = DISPLAY.width / 2;
  for (const words of Object.values(HINT)) {
    const rest = hintLine(words, false), flash = hintLine(words, true);
    // Measured in the firmware font: both forms fit the hint box with a pixel to spare.
    assert.ok(getTextWidth(rest) <= HINT_LINE.width - 1, `"${rest}" is ${getTextWidth(rest)} px`);
    assert.ok(getTextWidth(flash) <= HINT_LINE.width - 1, `"${flash}" is ${getTextWidth(flash)} px`);
    // The words start at exactly the same pixel in both forms.
    const left = (line: string) => HINT_LINE.x + getTextWidth(line.slice(0, line.indexOf(words)) + words) - getTextWidth(words);
    assert.equal(left(flash), left(rest), `"${words}" moves when it flashes`);
    assert.equal(flash.trim(), `${FLASH_MARK.before}${words}${FLASH_MARK.after}`.trim());
    assert.equal(rest.trim(), words);
    // Centred on the display's centre line, or as near as the flash form allows inside the box.
    const mid = left(rest) + getTextWidth(words) / 2;
    const flashRight = HINT_LINE.x + getTextWidth(flash);
    assert.ok(Math.abs(mid - centre) <= 6 || flashRight >= HINT_LINE.x + HINT_LINE.width - 12,
      `"${words}" centred at ${mid}, flash ends at ${flashRight}`);
    // Never in the set list column, the bottom-right corner or the clear centre (the box is below it).
    assert.ok(left(flash) - getTextWidth(FLASH_MARK.before) >= HINT_LINE.x);
    assert.ok(flashRight <= BOTTOM_RIGHT.x);
  }
});
test('1.1.3 collision rule: long exercise and workout names are cut with an ellipsis before the timer', () => {
  const names = ['Single-leg Romanian deadlift with a long pause', 'Bulgarian split squat, rear foot elevated', 'Copenhagen side plank',
    'Bulgarian split squat', 'Back squat', 'W'.repeat(40), 'Dumbbell bench press on the incline bench at 30 degrees'];
  const running = [{ key: 'R' as const, exerciseId: 'x', name: 'x', setNumber: 1, holdUntil: NOW + 3_599_000, restUntil: null }];
  for (const name of names) for (const timers of [[], running]) {
    const sel = selection({ name, workout: name, side: 'R', setNumber: 12, setCount: 12, completed: true });
    const panels = workoutPanels(snapshot({ selection: sel, timers }), NOW);
    assertFits(panels);
    const [first, second] = panels[1].split('\n');
    // Measured in the G2 font: the top-left text ends before the timer's left edge, with a pixel to spare.
    for (const line of [first, second]) assert.ok(TOP_LEFT.x + getTextWidth(line) < TIMER_BOX.x, `"${line}" reaches the timer`);
    if (getTextWidth(name) > TOP_LEFT.width - 1) {
      assert.ok(first.endsWith('...'), `"${first}" is cut with an ellipsis`);
      assert.ok(name.startsWith(first.slice(0, -3)), 'the cut keeps the start of the name');
    } else assert.equal(first, name, 'a name that fits is not cut');
    assert.equal(second, 'Done 12/12 R');
    // The workout name top right starts after the timer's right edge.
    const workout = panels[TOP_RIGHT_PANEL].split('\n')[1];
    assert.ok(DISPLAY.width - TIMER_RIGHT_INSET - getTextWidth(workout) >= TIMER_BOX.x + TIMER_BOX.width, `"${workout}" reaches the timer`);
    // And the timer itself stays inside its box.
    for (const line of panels[TIMER_PANEL].split('\n')) assert.ok(getTextWidth(line) <= TIMER_BOX.width - 1);
  }
  // The longest timer line that can occur still leaves the top-left text room on its left.
  const widest = Math.max(...['R HOLD 59:59', 'End 00:00:00', 'GYM DONE'].map(getTextWidth));
  assert.ok(DISPLAY.width / 2 - widest / 2 > TOP_LEFT.x + TOP_LEFT.width - 1);
});

test('1.1.3: the top centre shows only a running timer, or GYM DONE at the end', () => {
  const rest = { key: 'both' as const, exerciseId: 'back-squat', name: 'Back squat', setNumber: 1, holdUntil: null, restUntil: NOW + 87_000 };
  assert.match(workoutPanels(snapshot({ timers: [rest] }), NOW)[TIMER_PANEL], /^REST 01:27\nEnd \d\d:\d\d:\d\d$/);
  assert.match(workoutPanels(snapshot({ timers: [{ ...rest, key: 'L', holdUntil: NOW + 45_000, restUntil: null }] }), NOW)[TIMER_PANEL], /^L HOLD 00:45\nEnd /);
  assert.match(workoutPanels(snapshot({ timers: [{ ...rest, restUntil: NOW - 1000 }] }), NOW)[TIMER_PANEL], /^DONE\nEnd /, 'an ended rest stays as DONE (as in 1.1.1)');
  assert.equal(workoutPanels(snapshot(), NOW)[TIMER_PANEL], '');
  assert.equal(workoutPanels(snapshot({ gym: null }), NOW)[TIMER_PANEL], '');
  assert.equal(workoutPanels(snapshot({ gym: null }), NOW)[TOP_RIGHT_PANEL], 'WORKOUT GLASS\nFull body B', 'before the gym starts');
  const finished = workoutPanels(snapshot({ gym: { startedAt: NOW - 754_000, finishedAt: NOW - 1000 } }), NOW + 60_000);
  assert.equal(finished[TIMER_PANEL], 'GYM DONE');
  assert.equal(finished[TOP_RIGHT_PANEL], 'Gym 12:33\nFull body B', 'the gym clock stops at the finish');
  // A second timer (the other side) stays bottom right.
  const both = workoutPanels(snapshot({ timers: [{ ...rest, key: 'L' }, { ...rest, key: 'R', restUntil: NOW + 30_000 }] }), NOW);
  assert.match(both[TIMER_PANEL], /^L REST 01:27/);
  assert.equal(both[3], 'R REST 00:30');
});