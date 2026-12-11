// The glasses display snapshot, validated before it is saved or drawn. No historical log data.
export const GLASS_SCHEMA = 1;
export const GLASS_STALE_MS = 10_000;
/** Most sets of one exercise sent to the glasses (the phone allows adding sets without limit). */
export const MAX_SETS = 60;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const time = value => Number.isSafeInteger(value) && value >= 0 && value <= 8_640_000_000_000_000;
const text = (value, max = 160) => typeof value === 'string' && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
const number = value => value === null || (Number.isFinite(value) && value >= 0 && value <= 1_000_000);
function requireThat(condition) { if (!condition) throw new Error('Invalid workout snapshot'); }
function values(value) {
  requireThat(object(value) && [value.reps, value.seconds, value.weight].every(number) &&
    (value.unit === null || ['kg', 'lb', 'cm'].includes(value.unit)));
  return { reps: value.reps, seconds: value.seconds, weight: value.weight, unit: value.unit };
}

/** Validate and canonicalize before storing, displaying, or comparing equal versions. */
export function validateSnapshot(input) {
  requireThat(object(input) && input.schemaVersion === GLASS_SCHEMA && Number.isSafeInteger(input.version) &&
    input.version > 0 && time(input.updatedAt) && typeof input.pendingLog === 'boolean');
  requireThat(input.runId === null || (text(input.runId, 100) && input.runId.length > 0));
  let gym = null, selection = null;
  if (input.gym !== null) {
    requireThat(object(input.gym) && time(input.gym.startedAt) && (input.gym.finishedAt === null ||
      (time(input.gym.finishedAt) && input.gym.finishedAt >= input.gym.startedAt)) && input.runId !== null);
    gym = { startedAt: input.gym.startedAt, finishedAt: input.gym.finishedAt };
  }
  if (input.selection !== null) {
    const s = input.selection;
    requireThat(object(s) && ['sessionId', 'workout', 'exerciseId', 'name'].every(k => text(s[k]) && s[k].length > 0) &&
      Number.isSafeInteger(s.setNumber) && s.setNumber > 0 && Number.isSafeInteger(s.setCount) &&
      s.setCount >= s.setNumber && s.setCount <= 1000 && [null, 'L', 'R'].includes(s.side) &&
      typeof s.completed === 'boolean' && ['reps', 'hold', 'checklist'].includes(s.kind) && (s.next === null || text(s.next)));
    // 1.1.1: every set of the exercise, in the order they are done, for the glasses' set list. Optional, so a
    // snapshot saved by 1.1.0 still loads (it shows no list until the next change).
    const sets = s.sets === undefined ? [] : s.sets;
    requireThat(Array.isArray(sets) && sets.length <= MAX_SETS);
    const current = s.current === undefined ? null : s.current;
    requireThat(current === null || (Number.isSafeInteger(current) && current >= 0 && current < sets.length));
    selection = { sessionId: s.sessionId, workout: s.workout, exerciseId: s.exerciseId, name: s.name,
      setNumber: s.setNumber, setCount: s.setCount, side: s.side, completed: s.completed, kind: s.kind,
      target: values(s.target), logged: values(s.logged), next: s.next,
      sets: sets.map(set => {
        requireThat(object(set) && [null, 'L', 'R'].includes(set.side) && typeof set.done === 'boolean');
        return { side: set.side, done: set.done, ...values(set) };
      }),
      current };
  }
  requireThat(Array.isArray(input.timers) && input.timers.length <= 3);
  const keys = new Set();
  const timers = input.timers.map(t => {
    requireThat(object(t) && ['both', 'L', 'R'].includes(t.key) && !keys.has(t.key) && text(t.exerciseId) &&
      text(t.name) && Number.isSafeInteger(t.setNumber) && t.setNumber > 0 &&
      (t.holdUntil === null || time(t.holdUntil)) && (t.restUntil === null || time(t.restUntil)) &&
      (t.holdUntil !== null || t.restUntil !== null) &&
      (t.holdUntil === null || t.restUntil === null || t.restUntil >= t.holdUntil) &&
      // 1.1.8: when a timed set started, so the glasses can count it up. Optional: older snapshots have none.
      (t.holdFrom === undefined || t.holdFrom === null || (time(t.holdFrom) && t.holdUntil !== null && t.holdFrom <= t.holdUntil)));
    keys.add(t.key);
    return { key: t.key, exerciseId: t.exerciseId, name: t.name, setNumber: t.setNumber,
      holdUntil: t.holdUntil, restUntil: t.restUntil, holdFrom: t.holdFrom ?? null };
  }).sort((a, b) => a.key.localeCompare(b.key));
  requireThat(!timers.length || (gym !== null && gym.finishedAt === null));
  return { schemaVersion: GLASS_SCHEMA, version: input.version, runId: input.runId, gym, selection,
    timers, pendingLog: input.pendingLog, updatedAt: input.updatedAt };
}

/** Advance only a published chain; never infer logging or an unpublished next exercise. */
export function timerPhase(timer, now) {
  if (timer.holdUntil !== null && now < timer.holdUntil) return { phase: 'HOLD', until: timer.holdUntil };
  if (timer.restUntil !== null && now < timer.restUntil) return { phase: 'REST', until: timer.restUntil };
  return { phase: 'DONE', until: timer.restUntil ?? timer.holdUntil };
}
