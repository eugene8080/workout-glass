// Glasses layout, panel text and native containers (src/glass/layout.ts, panels.ts, native.ts).
// Layout tests adapted from Workout Glass 0.2.1 (g2/tests/layout.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getTextWidth, measureTextWrap } from '@evenrealities/pretext';
import {
  CENTRAL_EXCLUSION, DISPLAY, TIMER_CORNER, TIMER_RIGHT_INSET, WORKOUT_CORNERS, assertClearCenter, intersects, rightAlignedNativeText,
} from '../src/glass/layout.ts';
import { duration, workoutPanels, type Selection, type Snapshot } from '../src/glass/panels.ts';
import { panels as nativePanels } from '../src/glass/native.ts';

const NOW = Date.UTC(2026, 11, 10, 9, 30, 0);
const selection = (over: Partial<Selection> = {}): Selection => ({
  sessionId: '2026-12-10_thu', workout: 'Full body B', exerciseId: 'bulgarian-split-squat', name: 'Bulgarian split squat',
  setNumber: 2, setCount: 3, side: 'L', completed: false, kind: 'reps',
  target: { reps: 8, seconds: null, weight: 10, unit: 'kg' }, logged: { reps: null, seconds: null, weight: 12, unit: 'kg' },
  next: 'Single-leg calf raise', ...over,
});
const snapshot = (over: Partial<Snapshot> = {}): Snapshot => ({
  gym: { startedAt: NOW - 754_000, finishedAt: null }, selection: selection(), timers: [], ...over,
});

/** Every line of every panel fits its corner in the firmware font, on one line, at most two lines. */
function assertFits(panels: string[]): void {
  assert.equal(panels.length, 4);
  panels.forEach((panel, i) => {
    const lines = panel.split('\n');
    assert.ok(lines.length <= 2, `panel ${i}: ${lines.length} lines`);
    for (const line of lines) {
      assert.ok(getTextWidth(line) <= WORKOUT_CORNERS[i].width, `panel ${i} "${line}" is ${getTextWidth(line)} px`);
      assert.equal(measureTextWrap(line, WORKOUT_CORNERS[i].width).lineCount <= 1, true, line);
    }
  });
}

test('all countdowns, DONE and clock digits fit the timer corner inside the right inset', () => {
  const lines = ['REST DONE', 'WORKOUT GLASS', 'GYM DONE', 'L REST 01:30', 'R HOLD 00:45'];
  for (let seconds = 1; seconds <= 1800; seconds += 7) lines.push(`REST ${duration(seconds)}`);
  for (let hour = 0; hour < 24; hour++) for (const minute of ['00', '37', '59']) lines.push(`End ${String(hour).padStart(2, '0')}:${minute}:59`);
  for (const line of lines) {
    const padded = rightAlignedNativeText(line);
    assert.equal(padded.trimStart(), line);
    const slack = TIMER_CORNER.width - getTextWidth(padded);
    assert.ok(slack >= 0 && slack < getTextWidth(' '), `${line}: slack ${slack}`);
  }
  assert.equal(TIMER_CORNER.x + TIMER_CORNER.width, DISPLAY.width - TIMER_RIGHT_INSET);
  assert.throws(() => rightAlignedNativeText('W'.repeat(40)), /exceeds corner/);
});

test('the four corners keep the centre clear and nothing reaches the right 8 px', () => {
  assert.deepEqual(CENTRAL_EXCLUSION, { x: 144, y: 72, width: 288, height: 144 });
  assert.equal(WORKOUT_CORNERS.length, 4);
  for (const rect of WORKOUT_CORNERS) {
    assert.equal(intersects(rect, CENTRAL_EXCLUSION), false);
    assert.ok(rect.x + rect.width <= DISPLAY.width - TIMER_RIGHT_INSET);
    assert.ok(rect.height >= 54, 'two full native lines');
  }
  for (const rect of [CENTRAL_EXCLUSION, { x: 143, y: 71, width: 2, height: 2 }, { x: 0, y: 0, width: 576, height: 288 }]) {
    assert.throws(() => assertClearCenter([rect]));
  }
  assert.throws(() => assertClearCenter([{ x: 560, y: 0, width: 10, height: 20 }]), /right inset/);
  assert.throws(() => assertClearCenter([{ x: -1, y: 0, width: 20, height: 20 }]), /fit the 576x288/);
});

test('a set: exercise and set top left, values and gym clock bottom left, next exercise bottom right', () => {
  const panels = workoutPanels(snapshot(), NOW);
  assertFits(panels);
  assert.equal(panels[0], 'WORKOUT GLASS\nFull body B');
  assert.equal(panels[1], 'Bulgarian split squat\nSet 2/3 L');
  assert.equal(panels[2], '8 reps / 12 kg\nGym 12:34');
  // The bottom-right corner is 168 px wide (0.2.1 layout): a long next name is truncated, never wrapped.
  assert.match(panels[3], /^Next\nSingle-leg calf r/);
});

test('rest timers: the first in the timer corner with its end time, the other side bottom right, DONE when over', () => {
  const timers = [
    { key: 'L' as const, exerciseId: 'x', name: 'x', setNumber: 1, holdUntil: null, restUntil: NOW + 90_000 },
    { key: 'R' as const, exerciseId: 'x', name: 'x', setNumber: 2, holdUntil: null, restUntil: NOW - 1 },
  ];
  const panels = workoutPanels(snapshot({ timers }), NOW);
  assertFits(panels);
  assert.equal(panels[0], `L REST 01:30\nEnd ${new Date(NOW + 90_000).toLocaleTimeString('en-GB', { hour12: false })}`);
  assert.equal(panels[3], 'R DONE');
  const hold = workoutPanels(snapshot({ timers: [{ key: 'both', exerciseId: 'p', name: 'Plank', setNumber: 1, holdUntil: NOW + 30_000, restUntil: NOW + 90_000 }],
    selection: selection({ kind: 'hold', side: null, name: 'Plank', target: { reps: null, seconds: 30, weight: null, unit: null }, logged: { reps: null, seconds: 30, weight: null, unit: null } }) }), NOW);
  assert.match(hold[0], /^HOLD 00:30\n/);
  assert.match(hold[2], /^30s\n/);
});

test('rest day pick, no workouts, all sets done and long names', () => {
  const pick = workoutPanels(snapshot({ selection: null }), NOW, { pick: { name: 'Short session', exercises: 4, position: 2, total: 3 } });
  assertFits(pick);
  assert.deepEqual(pick.map(p => p.split('\n')[0]), ['WORKOUT GLASS', 'Short session', 'Press: use today', 'Swipe: change']);
  assertFits(workoutPanels(snapshot({ selection: null }), NOW, { empty: true }));
  const done = workoutPanels(snapshot({ selection: selection({ completed: true, setNumber: 3 }) }), NOW, { allDone: true });
  assert.equal(done[3], 'All sets done\nPress: finish gym');
  const long = workoutPanels(snapshot({ selection: selection({ name: 'Single-leg Romanian deadlift with a long pause at the bottom', next: 'Another exercise with a very long name indeed' }) }), NOW);
  assertFits(long);
  assert.ok(long[1].split('\n')[0].length < 60, 'long names are truncated, not wrapped');
});

test('native containers: four text panels, one input-capture container, right panels right-aligned', () => {
  const content = JSON.stringify(workoutPanels(snapshot(), NOW));
  const containers = nativePanels(content);
  assert.equal(containers.length, 4);
  assert.deepEqual(containers.map(c => c.containerID), [2, 7, 8, 9]);
  assert.equal(containers.filter(c => c.isEventCapture === 1).length, 1);
  assert.equal(containers[0].isEventCapture, 1, 'the timer corner captures gestures');
  for (const c of containers) {
    assert.ok(c.xPosition + c.width <= DISPLAY.width - TIMER_RIGHT_INSET);
    assert.ok(new TextEncoder().encode(c.content).length < 900, 'text updates stay below the native byte limit');
  }
  for (const i of [0, 3]) for (const line of containers[i].content.split('\n')) {
    assert.ok(TIMER_CORNER.width - getTextWidth(line) < getTextWidth(' ') || i === 3);
  }
  assert.throws(() => nativePanels('["one"]'), /Invalid native panels/);
  assert.throws(() => nativePanels('{"a":1}'), /Invalid native panels/);
});
