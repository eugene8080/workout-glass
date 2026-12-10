import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  completeSet, endWorkout, moveExercise, restRemaining, skipRest, startWorkout, tick, toSession,
  validateActive, IDLE_LIMIT_MS, type Active,
} from '../src/workout.ts';
import { decodeActive, encodeActive } from '../src/storage.ts';
import { MINUTE, MONDAY_9AM, sampleRoutine } from './fixtures.ts';

function done(active: Active, now: number): Active {
  const result = completeSet(active, now);
  assert.equal(result.kind, 'continue');
  return result.active;
}

test('done -> rest -> next set -> next exercise -> finish, with sides and a timed hold', () => {
  let t = MONDAY_9AM;
  let a = startWorkout(sampleRoutine(), t, 'wk-test1');
  assert.deepEqual([a.phase, a.position], ['set', { exercise: 0, step: 0 }]);

  // Squat set 1 done: target values logged, 60 s rest towards set 2.
  a = done(a, t += 30_000);
  assert.equal(a.phase, 'rest');
  assert.deepEqual(a.position, { exercise: 0, step: 1 });
  assert.equal(a.rest!.deadline, t + 60_000);
  assert.deepEqual([a.logged[0].reps, a.logged[0].weight, a.logged[0].set, a.logged[0].side], [10, 16, 1, null]);
  assert.equal(restRemaining(a, t + 1), 60);
  assert.equal(restRemaining(a, t + 59_001), 1);

  // The deadline passes: GO cue on set 2.
  a = tick(a, t += 60_000);
  assert.deepEqual([a.phase, a.cue, a.position.step], ['set', 'go', 1]);

  // Squat set 2 done: rest, then the next exercise (row, left side first).
  a = done(a, t += 30_000);
  assert.deepEqual([a.phase, a.position], ['rest', { exercise: 1, step: 0 }]);
  a = skipRest(a, t += 10_000);
  assert.deepEqual([a.phase, a.cue], ['set', 'go']);

  // Left side done: switch straight to the right side, no rest.
  a = done(a, t += 20_000);
  assert.deepEqual([a.phase, a.cue, a.position], ['set', 'switch', { exercise: 1, step: 1 }]);
  assert.equal(a.logged.at(-1)!.side, 'L');

  // Right side done: rest before the plank.
  a = done(a, t += 20_000);
  assert.deepEqual([a.phase, a.position], ['rest', { exercise: 2, step: 0 }]);
  assert.equal(a.logged.at(-1)!.side, 'R');
  a = tick(a, a.rest!.deadline);

  // Plank (a hold) is the last set: the workout finishes with every set in the session.
  const result = completeSet(a, t += 5 * MINUTE);
  assert.equal(result.kind, 'finished');
  if (result.kind !== 'finished') return;
  assert.equal(result.session.sets.length, 5);
  assert.deepEqual(result.session.sets.at(-1)!.seconds, 30);
  assert.equal(result.session.sets.at(-1)!.reps, null);
  assert.equal(result.session.startedAt, MONDAY_9AM);
  assert.equal(result.session.finishedAt, t);
});

test('resume after a restart in the middle of a rest keeps the absolute deadline', () => {
  const t0 = MONDAY_9AM;
  const resting = done(startWorkout(sampleRoutine(), t0, 'wk-resume'), t0 + 30_000);
  const saved = encodeActive(resting);

  // The WebView restarts 25 s into the 60 s rest.
  const restartAt = t0 + 30_000 + 25_000;
  const { active, problems } = decodeActive(saved);
  assert.deepEqual(problems, []);
  assert.ok(active);
  const resumed = tick(active, restartAt);
  assert.equal(resumed, active, 'Rest still running: no state change and no extra write');
  assert.equal(resumed.phase, 'rest');
  assert.equal(resumed.rest!.deadline, resting.rest!.deadline);
  assert.equal(restRemaining(resumed, restartAt), 35);
});

test('a deadline that passed while the app was suspended lands on the GO set screen at once', () => {
  const t0 = MONDAY_9AM;
  const resting = done(startWorkout(sampleRoutine(), t0, 'wk-suspend'), t0 + 30_000);
  // No tick ran for ten minutes (phone locked, WebView suspended); the first tick or launch is late.
  const late = resting.rest!.deadline + 10 * MINUTE;
  const { active } = decodeActive(encodeActive(resting));
  const after = tick(active!, late);
  assert.deepEqual([after.phase, after.cue, after.rest], ['set', 'go', null]);
  assert.deepEqual(after.position, { exercise: 0, step: 1 });
  assert.equal(restRemaining(after, late), 0);
  // Exactly one set is logged: the late tick did not invent work.
  assert.equal(after.logged.length, 1);
});

test('scroll moves between exercises, wraps, and lands on the first open set', () => {
  const t = MONDAY_9AM;
  let a = startWorkout(sampleRoutine(), t, 'wk-move');
  a = moveExercise(a, 1, t);
  assert.deepEqual(a.position, { exercise: 1, step: 0 });
  a = moveExercise(a, -1, t);
  a = moveExercise(a, -1, t);
  assert.deepEqual(a.position, { exercise: 2, step: 0 }, 'wraps from first to last');
  // Log the plank out of order, then return to it: all its sets are done, so the press moves on.
  const result = completeSet(a, t + 1000);
  assert.equal(result.kind, 'continue');
  a = result.active;
  assert.equal(a.phase, 'rest');
  assert.deepEqual(a.position, { exercise: 0, step: 0 }, 'next open set wraps to the first exercise');
  a = skipRest(a, t + 2000);
  a = moveExercise(a, -1, t + 3000);
  assert.deepEqual(a.position, { exercise: 2, step: 0 });
  const onDone = completeSet(a, t + 4000);
  assert.equal(onDone.kind, 'continue');
  assert.equal(onDone.active.logged.length, 1, 'no second log for a finished exercise');
  assert.deepEqual(onDone.active.position, { exercise: 0, step: 0 });
});

test('during a rest, scroll changes what comes next and the rest keeps running', () => {
  const t = MONDAY_9AM;
  const resting = done(startWorkout(sampleRoutine(), t, 'wk-rest-move'), t + 1000);
  const moved = moveExercise(resting, 1, t + 2000);
  assert.equal(moved.phase, 'rest');
  assert.equal(moved.rest!.deadline, resting.rest!.deadline);
  assert.deepEqual(moved.position, { exercise: 1, step: 0 });
});

test('actual reps from the long-press adjust replace the target in the log', () => {
  const result = completeSet(startWorkout(sampleRoutine(), MONDAY_9AM, 'wk-actual'), MONDAY_9AM + 1000, { reps: 8 });
  assert.equal(result.kind, 'continue');
  assert.equal(result.active.logged[0].reps, 8);
});

test('ending early saves the sets done, or nothing when no set was logged', () => {
  const t = MONDAY_9AM;
  const fresh = startWorkout(sampleRoutine(), t, 'wk-end');
  assert.equal(endWorkout(fresh, t + MINUTE), null);
  const one = done(fresh, t + MINUTE);
  const session = endWorkout(one, t + 2 * MINUTE);
  assert.ok(session);
  assert.equal(session.sets.length, 1);
  assert.equal(session.finishedAt - session.startedAt, 2 * MINUTE);
});

test('a workout left idle stops its clock at the last activity', () => {
  const t = MONDAY_9AM;
  const one = done(startWorkout(sampleRoutine(), t, 'wk-idle'), t + 5 * MINUTE);
  const session = toSession(one, t + 5 * MINUTE + IDLE_LIMIT_MS + 1);
  assert.equal(session.finishedAt, t + 5 * MINUTE);
});

test('a corrupt or inconsistent saved workout is refused, not guessed at', () => {
  const t = MONDAY_9AM;
  const resting = done(startWorkout(sampleRoutine(), t, 'wk-corrupt'), t + 1000);
  const shifted = { ...resting, rest: { ...resting.rest!, deadline: resting.rest!.deadline + 5000 } };
  assert.equal(validateActive(JSON.parse(JSON.stringify(shifted))).active, null);
  const outside = { ...resting, position: { exercise: 9, step: 0 } };
  assert.equal(validateActive(JSON.parse(JSON.stringify(outside))).active, null);
  assert.equal(decodeActive('{not json').active, null);
  assert.deepEqual(decodeActive('').problems, []);
  const ok = validateActive(JSON.parse(encodeActive(resting)));
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.active, resting);
});
