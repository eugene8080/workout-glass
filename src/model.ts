// Data model for Workout Glass. Pure: no SDK, DOM or storage access, so `node --test` can load it.
// Every value that enters from storage or an import passes through `validateData`, which returns
// a list of path-qualified errors instead of throwing, so the phone page can show all problems at once.

export const SCHEMA_VERSION = 1;

export type Unit = 'kg' | 'lb';
export type Mode = 'reps' | 'seconds';
export type Side = 'L' | 'R' | null;

export interface Exercise {
  id: string;
  name: string;
  sets: number;
  mode: Mode;
  /** Target reps (mode 'reps') or target seconds (mode 'seconds'). */
  target: number;
  /** Load per set; null means bodyweight. */
  weight: number | null;
  unit: Unit;
  /** Rest after a set, in seconds. 0 means go straight on. */
  rest: number;
  /** Left and right sets alternate: L1, R1, L2, R2 ... */
  eachSide: boolean;
}

export interface Routine {
  id: string;
  name: string;
  exercises: Exercise[];
}

export interface Settings {
  unit: Unit;
  rest: number;
  weeklyTarget: number;
}

export interface LoggedSet {
  /** Position in the routine snapshot of the session. */
  exerciseIndex: number;
  /** Position in that exercise's step list (sets × sides). */
  step: number;
  /** Exercise name at the time of logging; history matches "last time" by name. */
  exercise: string;
  set: number;
  side: Side;
  mode: Mode;
  reps: number | null;
  seconds: number | null;
  weight: number | null;
  unit: Unit;
  at: number;
}

export interface Session {
  id: string;
  routineId: string;
  routineName: string;
  startedAt: number;
  finishedAt: number;
  sets: LoggedSet[];
}

/** Monday-first week: index 0 is Monday, 6 is Sunday. Each entry is a routine id or null. */
export type WeekPlan = (string | null)[];

export interface Data {
  schema: typeof SCHEMA_VERSION;
  routines: Routine[];
  plan: WeekPlan;
  settings: Settings;
  history: Session[];
}

// Limits keep the glasses text inside the firmware's container limits and bound storage size.
export const LIMITS = {
  nameLength: 40,
  routines: 50,
  exercises: 30,
  sets: 20,
  reps: 200,
  seconds: 3600,
  weight: 2000,
  rest: 1800,
  weeklyTarget: 14,
  history: 5000,
  setsPerSession: 600,
} as const;

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function defaultSettings(): Settings {
  return { unit: 'kg', rest: 90, weeklyTarget: 3 };
}

export function emptyData(): Data {
  return { schema: SCHEMA_VERSION, routines: [], plan: [null, null, null, null, null, null, null], settings: defaultSettings(), history: [] };
}

/** Short random id. getRandomValues exists in browsers, WebViews and Node 20+. */
export function newId(prefix: string): string {
  const words = crypto.getRandomValues(new Uint32Array(2));
  return `${prefix}-${Array.from(words, w => w.toString(36)).join('')}`;
}

// ---------------------------------------------------------------------------------------------
// Validation helpers. Each returns the cleaned value or records an error under `path`.

export type Problems = string[];

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function text(value: unknown, path: string, problems: Problems, max: number = LIMITS.nameLength): string {
  if (typeof value !== 'string') { problems.push(`${path}: must be text`); return ''; }
  // Control characters would break the glasses' line layout; collapse whitespace runs.
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) { problems.push(`${path}: must not be empty`); return ''; }
  if ([...cleaned].length > max) { problems.push(`${path}: at most ${max} characters`); return cleaned; }
  return cleaned;
}

export function id(value: unknown, path: string, problems: Problems): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) { problems.push(`${path}: invalid id`); return ''; }
  return value;
}

export function integer(value: unknown, path: string, problems: Problems, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    problems.push(`${path}: must be a whole number from ${min} to ${max}`);
    return min;
  }
  return value;
}

/** Weight: 0..LIMITS.weight in steps of 0.25 (covers 1.25 kg plates and 2.5 lb). */
function weight(value: unknown, path: string, problems: Problems): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > LIMITS.weight || Math.round(value * 4) !== value * 4) {
    problems.push(`${path}: must be empty (bodyweight) or 0 to ${LIMITS.weight} in steps of 0.25`);
    return null;
  }
  return value;
}

function unit(value: unknown, path: string, problems: Problems): Unit {
  if (value !== 'kg' && value !== 'lb') { problems.push(`${path}: must be "kg" or "lb"`); return 'kg'; }
  return value;
}

function mode(value: unknown, path: string, problems: Problems): Mode {
  if (value !== 'reps' && value !== 'seconds') { problems.push(`${path}: must be "reps" or "seconds"`); return 'reps'; }
  return value;
}

function bool(value: unknown, path: string, problems: Problems): boolean {
  if (typeof value !== 'boolean') { problems.push(`${path}: must be true or false`); return false; }
  return value;
}

export function timestamp(value: unknown, path: string, problems: Problems): number {
  // 2020-01-01 to 2100-01-01: rejects seconds-based or garbage clocks without rejecting real data.
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1577836800000 || value > 4102444800000) {
    problems.push(`${path}: must be a millisecond timestamp`);
    return 0;
  }
  return value;
}

export function validateExercise(raw: unknown, path: string, problems: Problems): Exercise {
  if (!isObject(raw)) { problems.push(`${path}: must be an object`); return blankExercise(); }
  const m = mode(raw.mode, `${path}.mode`, problems);
  return {
    id: id(raw.id, `${path}.id`, problems),
    name: text(raw.name, `${path}.name`, problems),
    sets: integer(raw.sets, `${path}.sets`, problems, 1, LIMITS.sets),
    mode: m,
    target: integer(raw.target, `${path}.target`, problems, 1, m === 'reps' ? LIMITS.reps : LIMITS.seconds),
    weight: weight(raw.weight, `${path}.weight`, problems),
    unit: unit(raw.unit, `${path}.unit`, problems),
    rest: integer(raw.rest, `${path}.rest`, problems, 0, LIMITS.rest),
    eachSide: bool(raw.eachSide, `${path}.eachSide`, problems),
  };
}

export function validateRoutine(raw: unknown, path: string, problems: Problems): Routine {
  if (!isObject(raw)) { problems.push(`${path}: must be an object`); return { id: '', name: '', exercises: [] }; }
  const exercises = Array.isArray(raw.exercises) ? raw.exercises : null;
  if (!exercises) problems.push(`${path}.exercises: must be a list`);
  else if (exercises.length < 1 || exercises.length > LIMITS.exercises) {
    problems.push(`${path}.exercises: needs 1 to ${LIMITS.exercises} exercises`);
  }
  const routine: Routine = {
    id: id(raw.id, `${path}.id`, problems),
    name: text(raw.name, `${path}.name`, problems),
    exercises: (exercises ?? []).slice(0, LIMITS.exercises).map((e, i) => validateExercise(e, `${path}.exercises[${i}]`, problems)),
  };
  const ids = new Set<string>();
  routine.exercises.forEach((e, i) => {
    if (e.id && ids.has(e.id)) problems.push(`${path}.exercises[${i}].id: duplicate id`);
    ids.add(e.id);
  });
  return routine;
}

export function validateSet(raw: unknown, path: string, problems: Problems): LoggedSet {
  if (!isObject(raw)) { problems.push(`${path}: must be an object`); return blankSet(); }
  const m = mode(raw.mode, `${path}.mode`, problems);
  const side = raw.side === 'L' || raw.side === 'R' || raw.side === null ? raw.side : (problems.push(`${path}.side: must be "L", "R" or null`), null);
  const reps = raw.reps === null ? null : integer(raw.reps, `${path}.reps`, problems, 0, LIMITS.reps);
  const seconds = raw.seconds === null ? null : integer(raw.seconds, `${path}.seconds`, problems, 0, LIMITS.seconds);
  if (m === 'reps' && reps === null) problems.push(`${path}.reps: required for a reps set`);
  if (m === 'seconds' && seconds === null) problems.push(`${path}.seconds: required for a timed set`);
  return {
    exerciseIndex: integer(raw.exerciseIndex, `${path}.exerciseIndex`, problems, 0, LIMITS.exercises - 1),
    step: integer(raw.step, `${path}.step`, problems, 0, LIMITS.sets * 2 - 1),
    exercise: text(raw.exercise, `${path}.exercise`, problems),
    set: integer(raw.set, `${path}.set`, problems, 1, LIMITS.sets),
    side,
    mode: m,
    reps,
    seconds,
    weight: weight(raw.weight, `${path}.weight`, problems),
    unit: unit(raw.unit, `${path}.unit`, problems),
    at: timestamp(raw.at, `${path}.at`, problems),
  };
}

export function validateSession(raw: unknown, path: string, problems: Problems): Session {
  if (!isObject(raw)) { problems.push(`${path}: must be an object`); return blankSession(); }
  const sets = Array.isArray(raw.sets) ? raw.sets : (problems.push(`${path}.sets: must be a list`), []);
  if (sets.length > LIMITS.setsPerSession) problems.push(`${path}.sets: at most ${LIMITS.setsPerSession} sets`);
  const session: Session = {
    id: id(raw.id, `${path}.id`, problems),
    routineId: id(raw.routineId, `${path}.routineId`, problems),
    routineName: text(raw.routineName, `${path}.routineName`, problems),
    startedAt: timestamp(raw.startedAt, `${path}.startedAt`, problems),
    finishedAt: timestamp(raw.finishedAt, `${path}.finishedAt`, problems),
    sets: sets.slice(0, LIMITS.setsPerSession).map((s, i) => validateSet(s, `${path}.sets[${i}]`, problems)),
  };
  if (session.finishedAt < session.startedAt) problems.push(`${path}.finishedAt: before startedAt`);
  return session;
}

export function validateSettings(raw: unknown, path: string, problems: Problems): Settings {
  if (!isObject(raw)) { problems.push(`${path}: must be an object`); return defaultSettings(); }
  return {
    unit: unit(raw.unit, `${path}.unit`, problems),
    rest: integer(raw.rest, `${path}.rest`, problems, 0, LIMITS.rest),
    weeklyTarget: integer(raw.weeklyTarget, `${path}.weeklyTarget`, problems, 1, LIMITS.weeklyTarget),
  };
}

/** Validate a complete data document of the current schema. Returns the cleaned copy and all problems. */
export function validateData(raw: unknown): { data: Data; problems: Problems } {
  const problems: Problems = [];
  if (!isObject(raw)) return { data: emptyData(), problems: ['data: must be an object'] };
  if (raw.schema !== SCHEMA_VERSION) problems.push(`schema: expected ${SCHEMA_VERSION}`);
  const routinesRaw = Array.isArray(raw.routines) ? raw.routines : (problems.push('routines: must be a list'), []);
  if (routinesRaw.length > LIMITS.routines) problems.push(`routines: at most ${LIMITS.routines}`);
  const routines = routinesRaw.slice(0, LIMITS.routines).map((r, i) => validateRoutine(r, `routines[${i}]`, problems));
  const routineIds = new Set<string>();
  routines.forEach((r, i) => {
    if (r.id && routineIds.has(r.id)) problems.push(`routines[${i}].id: duplicate id`);
    routineIds.add(r.id);
  });
  let plan: WeekPlan = [null, null, null, null, null, null, null];
  if (!Array.isArray(raw.plan) || raw.plan.length !== 7) problems.push('plan: must list 7 weekdays');
  else {
    plan = raw.plan.map((entry, i) => {
      if (entry === null) return null;
      if (typeof entry !== 'string' || !routineIds.has(entry)) { problems.push(`plan[${i}]: unknown routine`); return null; }
      return entry;
    });
  }
  const historyRaw = Array.isArray(raw.history) ? raw.history : (problems.push('history: must be a list'), []);
  if (historyRaw.length > LIMITS.history) problems.push(`history: at most ${LIMITS.history} sessions`);
  const history = historyRaw.slice(0, LIMITS.history).map((s, i) => validateSession(s, `history[${i}]`, problems));
  const sessionIds = new Set<string>();
  history.forEach((s, i) => {
    if (s.id && sessionIds.has(s.id)) problems.push(`history[${i}].id: duplicate id`);
    sessionIds.add(s.id);
  });
  const settings = validateSettings(raw.settings, 'settings', problems);
  return { data: { schema: SCHEMA_VERSION, routines, plan, settings, history }, problems };
}

function blankExercise(): Exercise {
  return { id: '', name: '', sets: 1, mode: 'reps', target: 1, weight: null, unit: 'kg', rest: 0, eachSide: false };
}
function blankSet(): LoggedSet {
  return { exerciseIndex: 0, step: 0, exercise: '', set: 1, side: null, mode: 'reps', reps: 0, seconds: null, weight: null, unit: 'kg', at: 0 };
}
function blankSession(): Session {
  return { id: '', routineId: '', routineName: '', startedAt: 0, finishedAt: 0, sets: [] };
}

/** Deep copy through JSON: the model holds only JSON-safe values. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** A new exercise with the user's defaults. */
export function newExercise(settings: Settings, name = 'New exercise'): Exercise {
  return { id: newId('ex'), name, sets: 3, mode: 'reps', target: 10, weight: null, unit: settings.unit, rest: settings.rest, eachSide: false };
}
