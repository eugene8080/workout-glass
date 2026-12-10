// The active-workout state machine. Pure and immutable: every transition returns a new Active (or the
// same object when nothing changed, so callers can skip a storage write). Time always comes in as an
// argument; the rest countdown is an absolute deadline, never a decremented counter, so a suspended
// WebView that wakes late jumps straight to the correct state.
import {
  clone, id, integer, isObject, newId, timestamp, validateRoutine, validateSet,
  type LoggedSet, type Problems, type Routine, type Session, type Side,
} from './model.ts';
import { stepCount } from './plan.ts';

export const ACTIVE_SCHEMA = 1;
/** After this much inactivity, ending a workout stops the clock at the last activity, not "now". */
export const IDLE_LIMIT_MS = 30 * 60 * 1000;

export interface Position {
  exercise: number;
  step: number;
}

/** 'go' follows a rest; 'switch' follows the left side of an each-side set. */
export type Cue = 'none' | 'go' | 'switch';

export interface Rest {
  startedAt: number;
  seconds: number;
  deadline: number;
}

export interface Active {
  schema: typeof ACTIVE_SCHEMA;
  id: string;
  /** Snapshot taken at start, so editing or deleting the routine mid-workout cannot break indices. */
  routine: Routine;
  startedAt: number;
  lastActivityAt: number;
  phase: 'set' | 'rest';
  /** During 'set' the step on screen; during 'rest' the step that comes next. */
  position: Position;
  cue: Cue;
  rest: Rest | null;
  logged: LoggedSet[];
}

export interface StepInfo {
  set: number;
  side: Side;
}

export function stepInfo(routine: Routine, position: Position): StepInfo {
  const exercise = routine.exercises[position.exercise];
  if (!exercise) throw new Error('Position outside routine');
  if (!exercise.eachSide) return { set: position.step + 1, side: null };
  return { set: Math.floor(position.step / 2) + 1, side: position.step % 2 === 0 ? 'L' : 'R' };
}

export function startWorkout(routine: Routine, now: number, workoutId = newId('wk')): Active {
  if (!routine.exercises.length) throw new Error('Routine has no exercises');
  return {
    schema: ACTIVE_SCHEMA, id: workoutId, routine: clone(routine), startedAt: now, lastActivityAt: now,
    phase: 'set', position: { exercise: 0, step: 0 }, cue: 'none', rest: null, logged: [],
  };
}

export function isStepDone(active: Active, exercise: number, step: number): boolean {
  return active.logged.some(s => s.exerciseIndex === exercise && s.step === step);
}

export function doneSteps(active: Active, exercise: number): number {
  return new Set(active.logged.filter(s => s.exerciseIndex === exercise).map(s => s.step)).size;
}

/** First step of an exercise that is not logged yet, or null when every step is done. */
export function firstOpenStep(active: Active, exercise: number): number | null {
  const count = stepCount(active.routine.exercises[exercise]);
  for (let step = 0; step < count; step++) if (!isStepDone(active, exercise, step)) return step;
  return null;
}

/**
 * Where to go after `from`: later open steps of the same exercise, then earlier ones that were skipped,
 * then the following exercises, wrapping round to earlier exercises. null when the workout is complete.
 */
export function nextOpen(active: Active, from: Position): Position | null {
  const count = stepCount(active.routine.exercises[from.exercise]);
  for (let step = from.step + 1; step < count; step++) {
    if (!isStepDone(active, from.exercise, step)) return { exercise: from.exercise, step };
  }
  for (let step = 0; step < from.step; step++) {
    if (!isStepDone(active, from.exercise, step)) return { exercise: from.exercise, step };
  }
  const total = active.routine.exercises.length;
  for (let offset = 1; offset < total; offset++) {
    const exercise = (from.exercise + offset) % total;
    const step = firstOpenStep(active, exercise);
    if (step !== null) return { exercise, step };
  }
  return null;
}

export function isComplete(active: Active): boolean {
  return active.routine.exercises.every((_, exercise) => firstOpenStep(active, exercise) === null);
}

export interface Actual {
  reps?: number;
  seconds?: number;
}

export type CompleteResult =
  | { kind: 'continue'; active: Active }
  | { kind: 'finished'; active: Active; session: Session };

/**
 * "Set done" on the set screen: log the target (or the given actual reps/seconds), then rest, switch
 * sides, or finish. On an exercise whose sets are all done, the press moves on without logging.
 */
export function completeSet(active: Active, now: number, actual: Actual = {}): CompleteResult {
  if (active.phase !== 'set') return { kind: 'continue', active };
  const { position } = active;
  const exercise = active.routine.exercises[position.exercise];
  if (isStepDone(active, position.exercise, position.step)) {
    const next = nextOpen(active, position);
    if (!next) return { kind: 'finished', active, session: toSession(active, now) };
    return { kind: 'continue', active: { ...active, position: next, cue: 'none', lastActivityAt: now } };
  }
  const info = stepInfo(active.routine, position);
  const reps = exercise.mode === 'reps' ? actual.reps ?? exercise.target : null;
  const seconds = exercise.mode === 'seconds' ? actual.seconds ?? exercise.target : null;
  const entry: LoggedSet = {
    exerciseIndex: position.exercise, step: position.step, exercise: exercise.name, set: info.set, side: info.side,
    mode: exercise.mode, reps, seconds, weight: exercise.weight, unit: exercise.unit, at: now,
  };
  const logged = [...active.logged, entry];
  const after: Active = { ...active, logged, lastActivityAt: now };
  const next = nextOpen(after, position);
  if (!next) {
    const done: Active = { ...after, rest: null, cue: 'none' };
    return { kind: 'finished', active: done, session: toSession(done, now) };
  }
  // Left side done and the right side of the same set is next: switch without rest.
  if (info.side === 'L' && next.exercise === position.exercise && next.step === position.step + 1) {
    return { kind: 'continue', active: { ...after, phase: 'set', position: next, cue: 'switch', rest: null } };
  }
  if (exercise.rest > 0) {
    const rest: Rest = { startedAt: now, seconds: exercise.rest, deadline: now + exercise.rest * 1000 };
    return { kind: 'continue', active: { ...after, phase: 'rest', position: next, cue: 'none', rest } };
  }
  return { kind: 'continue', active: { ...after, phase: 'set', position: next, cue: 'go', rest: null } };
}

/** Press during rest: end the rest now and show the next set with a GO cue. */
export function skipRest(active: Active, now: number): Active {
  if (active.phase !== 'rest') return active;
  return { ...active, phase: 'set', cue: 'go', rest: null, lastActivityAt: now };
}

/**
 * Called on every timer tick and on every launch. A deadline that passed while the app was suspended
 * or closed ends the rest exactly as if the tick had arrived on time. Returns the same object when
 * nothing changed.
 */
export function tick(active: Active, now: number): Active {
  if (active.phase !== 'rest' || !active.rest || now < active.rest.deadline) return active;
  return { ...active, phase: 'set', cue: 'go', rest: null };
}

/** Whole seconds left in the rest, rounded up so the display reaches 0 exactly at the deadline. */
export function restRemaining(active: Active, now: number): number {
  if (active.phase !== 'rest' || !active.rest) return 0;
  return Math.max(0, Math.min(active.rest.seconds, Math.ceil((active.rest.deadline - now) / 1000)));
}

/**
 * Scroll on the glasses: move to the previous (-1) or next (+1) exercise, wrapping round. The new
 * position is that exercise's first open step, or its first step when all are done. During a rest
 * this changes what comes next; the rest keeps running.
 */
export function moveExercise(active: Active, delta: -1 | 1, now: number): Active {
  const total = active.routine.exercises.length;
  const exercise = (active.position.exercise + delta + total) % total;
  const step = firstOpenStep(active, exercise) ?? 0;
  return { ...active, position: { exercise, step }, cue: active.phase === 'rest' ? active.cue : 'none', lastActivityAt: now };
}

/** Session record for history. The clock stops at the last activity when the workout was left idle. */
export function toSession(active: Active, now: number): Session {
  const finishedAt = now - active.lastActivityAt > IDLE_LIMIT_MS ? active.lastActivityAt : now;
  return {
    id: active.id, routineId: active.routine.id, routineName: active.routine.name,
    startedAt: active.startedAt, finishedAt: Math.max(finishedAt, active.startedAt), sets: clone(active.logged),
  };
}

/** "End workout" from the menu: a session when at least one set was logged, otherwise nothing. */
export function endWorkout(active: Active, now: number): Session | null {
  return active.logged.length ? toSession(active, now) : null;
}

// ---------------------------------------------------------------------------------------------
// Storage validation for the active workout. A corrupt record is refused rather than guessed at.

export function validateActive(raw: unknown): { active: Active | null; problems: Problems } {
  const problems: Problems = [];
  if (raw === null) return { active: null, problems };
  if (!isObject(raw)) return { active: null, problems: ['active: must be an object'] };
  if (raw.schema !== ACTIVE_SCHEMA) problems.push(`active.schema: expected ${ACTIVE_SCHEMA}`);
  const routine = validateRoutine(raw.routine, 'active.routine', problems);
  const startedAt = timestamp(raw.startedAt, 'active.startedAt', problems);
  const lastActivityAt = timestamp(raw.lastActivityAt, 'active.lastActivityAt', problems);
  const phase = raw.phase === 'set' || raw.phase === 'rest' ? raw.phase : (problems.push('active.phase: must be "set" or "rest"'), 'set' as const);
  const cue = raw.cue === 'none' || raw.cue === 'go' || raw.cue === 'switch' ? raw.cue : (problems.push('active.cue: invalid'), 'none' as const);
  let position: Position = { exercise: 0, step: 0 };
  if (!isObject(raw.position)) problems.push('active.position: must be an object');
  else {
    const exercise = integer(raw.position.exercise, 'active.position.exercise', problems, 0, Math.max(0, routine.exercises.length - 1));
    const steps = routine.exercises[exercise] ? stepCount(routine.exercises[exercise]) : 1;
    position = { exercise, step: integer(raw.position.step, 'active.position.step', problems, 0, steps - 1) };
  }
  let rest: Rest | null = null;
  if (raw.rest !== null) {
    if (!isObject(raw.rest)) problems.push('active.rest: must be an object or null');
    else {
      rest = {
        startedAt: timestamp(raw.rest.startedAt, 'active.rest.startedAt', problems),
        seconds: integer(raw.rest.seconds, 'active.rest.seconds', problems, 1, 1800),
        deadline: timestamp(raw.rest.deadline, 'active.rest.deadline', problems),
      };
      if (rest.deadline !== rest.startedAt + rest.seconds * 1000) problems.push('active.rest.deadline: does not match its start and length');
    }
  }
  if (phase === 'rest' && !rest) problems.push('active.rest: required during a rest');
  const loggedRaw = Array.isArray(raw.logged) ? raw.logged : (problems.push('active.logged: must be a list'), []);
  const logged = loggedRaw.map((s, i) => validateSet(s, `active.logged[${i}]`, problems));
  logged.forEach((s, i) => {
    const exercise = routine.exercises[s.exerciseIndex];
    if (!exercise || s.step >= stepCount(exercise)) problems.push(`active.logged[${i}]: outside the routine`);
  });
  const active: Active = {
    schema: ACTIVE_SCHEMA, id: id(raw.id, 'active.id', problems), routine, startedAt, lastActivityAt,
    phase, position, cue, rest: phase === 'rest' ? rest : null, logged,
  };
  return problems.length ? { active: null, problems } : { active, problems };
}
