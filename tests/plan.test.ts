import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateMinutes, homeOrder, lastSetFor, lastTime, plannedRoutine, weekProgress, weekStart, weekdayIndex } from '../src/plan.ts';
import { prescriptionText, targetText, clockText, minutesText } from '../src/format.ts';
import { DAY, MINUTE, MONDAY_9AM, sampleData, sampleRoutine, session } from './fixtures.ts';
import type { LoggedSet } from '../src/model.ts';

function set(exercise: string, reps: number, weight: number | null, setNumber = 1, side: LoggedSet['side'] = null): LoggedSet {
  return { exerciseIndex: 0, step: 0, exercise, set: setNumber, side, mode: 'reps', reps, seconds: null, weight, unit: 'kg', at: MONDAY_9AM };
}

test('week starts on Monday at local midnight; today follows the plan', () => {
  assert.equal(weekdayIndex(MONDAY_9AM), 0);
  assert.equal(weekdayIndex(MONDAY_9AM + 6 * DAY), 6);
  assert.equal(weekStart(MONDAY_9AM + 3 * DAY), new Date(2026, 2, 2).getTime());
  const data = sampleData();
  assert.equal(plannedRoutine(data, MONDAY_9AM)?.id, 'rt-sample');
  assert.equal(plannedRoutine(data, MONDAY_9AM + DAY), null);
  const second = { ...sampleRoutine(), id: 'rt-second', name: 'Second' };
  const two = { ...data, routines: [second, data.routines[0]] };
  assert.deepEqual(homeOrder(two, MONDAY_9AM).map(r => r.id), ['rt-sample', 'rt-second'], "today's plan first");
  assert.deepEqual(homeOrder(two, MONDAY_9AM + DAY).map(r => r.id), ['rt-second', 'rt-sample'], 'user order otherwise');
});

test('weekly count against the target and a streak of weeks on target', () => {
  const data = sampleData();
  const weeks = (n: number) => MONDAY_9AM - n * 7 * DAY;
  data.history = [
    // This week: 2 sessions (target 3, not met yet).
    session('wk-s1', MONDAY_9AM), session('wk-s2', MONDAY_9AM + DAY),
    // Last week and the week before: 3 each (met). Three weeks ago: 1 (breaks the streak).
    ...[1, 2].flatMap(w => [0, 2, 4].map(d => session(`wk-w${w}d${d}`, weeks(w) + d * DAY))),
    session('wk-old', weeks(3)),
  ];
  assert.deepEqual(weekProgress(data, MONDAY_9AM + 2 * DAY), { done: 2, target: 3, streak: 2 });
  data.history.push(session('wk-s3', MONDAY_9AM + 2 * DAY));
  assert.deepEqual(weekProgress(data, MONDAY_9AM + 3 * DAY), { done: 3, target: 3, streak: 3 });
  data.settings = { ...data.settings, weeklyTarget: 1 };
  assert.equal(weekProgress(data, MONDAY_9AM + 3 * DAY).streak, 4);
  assert.deepEqual(weekProgress(sampleData(), MONDAY_9AM), { done: 0, target: 3, streak: 0 });
});

test('last time finds the newest session with the exercise, matching set number and side', () => {
  const history = [
    session('wk-old', MONDAY_9AM - 7 * DAY, [set('Goblet squat', 8, 14)]),
    session('wk-new', MONDAY_9AM - DAY, [set('goblet  SQUAT', 10, 16, 1), set('Goblet squat', 9, 16, 2)]),
    session('wk-other', MONDAY_9AM - 2 * DAY, [set('Row', 10, 12, 1, 'L')]),
  ];
  const last = lastTime(history, 'Goblet squat');
  assert.equal(last?.at, MONDAY_9AM - DAY);
  assert.equal(lastSetFor(last, 2, null)?.reps, 9);
  assert.equal(lastSetFor(last, 3, null)?.reps, 9, 'falls back to the last logged set');
  assert.equal(lastSetFor(lastTime(history, 'Row'), 1, 'L')?.side, 'L');
  assert.equal(lastTime(history, 'Plank'), null);
  assert.equal(lastTime(history, 'Goblet squat', MONDAY_9AM - DAY)?.at, MONDAY_9AM - 7 * DAY);
});

test('estimates and text formats', () => {
  const routine = sampleRoutine();
  const minutes = estimateMinutes(routine);
  assert.ok(minutes >= 5 && minutes % 5 === 0);
  assert.equal(targetText(routine.exercises[0]), '10 × 16 kg');
  assert.equal(targetText(routine.exercises[1], 'L'), 'L 8 × 12 kg');
  assert.equal(targetText(routine.exercises[2]), '30 s hold');
  assert.equal(targetText({ ...routine.exercises[0], weight: null }), '10 reps');
  assert.equal(prescriptionText(routine.exercises[1]), '1 × 8 × 12 kg each side');
  assert.equal(clockText(59), '0:59');
  assert.equal(clockText(1800), '30:00');
  assert.equal(clockText(3725), '1:02:05');
  assert.equal(minutesText(42 * MINUTE), '42 min');
  assert.equal(minutesText(65 * MINUTE), '1 h 05 min');
});
