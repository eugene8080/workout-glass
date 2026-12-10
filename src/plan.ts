// Week plan, time estimates, weekly progress and "last time" lookups. Pure functions over Data.
import type { Data, Exercise, LoggedSet, Routine, Session } from './model.ts';

/** Monday-first weekday index (0 = Monday) in the device's local time zone. */
export function weekdayIndex(at: number): number {
  return (new Date(at).getDay() + 6) % 7;
}

/** The routine planned for the day of `at`, if it still exists. */
export function plannedRoutine(data: Data, at: number): Routine | null {
  const routineId = data.plan[weekdayIndex(at)];
  return routineId ? data.routines.find(r => r.id === routineId) ?? null : null;
}

/**
 * Order of routines for the glasses home screen: today's planned routine first, then the rest in the
 * user's order. Scrolling on the glasses walks this list.
 */
export function homeOrder(data: Data, at: number): Routine[] {
  const today = plannedRoutine(data, at);
  return today ? [today, ...data.routines.filter(r => r.id !== today.id)] : [...data.routines];
}

/** Work steps for one exercise: each set once, or L then R when it is done each side. */
export function stepCount(exercise: Exercise): number {
  return exercise.sets * (exercise.eachSide ? 2 : 1);
}

/**
 * Rough duration in whole minutes, rounded to 5. Assumes about 3 s per rep plus 15 s to set up each
 * set, the timed seconds for holds, and the programmed rest after every set except the last.
 */
export function estimateMinutes(routine: Routine): number {
  let seconds = 0;
  routine.exercises.forEach((exercise, index) => {
    const steps = stepCount(exercise);
    const work = exercise.mode === 'reps' ? exercise.target * 3 : exercise.target;
    seconds += steps * (work + 15);
    // Sides switch without rest, so rests come once per set number.
    const rests = exercise.sets - (index === routine.exercises.length - 1 ? 1 : 0);
    seconds += Math.max(0, rests) * exercise.rest;
  });
  return Math.max(5, Math.round(seconds / 300) * 5);
}

/** Local midnight on the Monday of the week containing `at`. */
export function weekStart(at: number): number {
  const date = new Date(at);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - weekdayIndex(at));
  return date.getTime();
}

/** The Monday one week earlier, computed by calendar date so daylight-saving changes stay correct. */
function previousWeek(start: number): number {
  const date = new Date(start);
  date.setDate(date.getDate() - 7);
  return date.getTime();
}

/** True when a session of this routine started on the local calendar day of 
ow. */
export function doneToday(history: readonly Session[], routineId: string, now: number): boolean {
  const day = new Date(now).toDateString();
  return history.some(s => s.routineId === routineId && new Date(s.startedAt).toDateString() === day);
}

export function sessionsInWeek(history: readonly Session[], start: number): number {
  const date = new Date(start);
  date.setDate(date.getDate() + 7);
  const end = date.getTime();
  return history.filter(s => s.startedAt >= start && s.startedAt < end).length;
}

export interface WeekProgress {
  done: number;
  target: number;
  /** Consecutive weeks that met the target, counting this week only once it has met the target. */
  streak: number;
}

export function weekProgress(data: Data, now: number): WeekProgress {
  const target = data.settings.weeklyTarget;
  const thisWeek = weekStart(now);
  const done = sessionsInWeek(data.history, thisWeek);
  let streak = done >= target ? 1 : 0;
  // Walk back from last week; stop at the first week below target. Bounded by the oldest session.
  const oldest = data.history.reduce((min, s) => Math.min(min, s.startedAt), now);
  for (let start = previousWeek(thisWeek); start >= weekStart(oldest); start = previousWeek(start)) {
    if (sessionsInWeek(data.history, start) >= target) streak++;
    else break;
  }
  return { done, target, streak };
}

/** Exercise names match across routines and edits when they agree ignoring case and spacing. */
export function exerciseKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface LastTime {
  at: number;
  sets: LoggedSet[];
}

/** The most recent session's logged sets for an exercise name, newest session first. */
export function lastTime(history: readonly Session[], exerciseName: string, before = Infinity): LastTime | null {
  const key = exerciseKey(exerciseName);
  let best: LastTime | null = null;
  for (const session of history) {
    if (session.startedAt >= before) continue;
    const sets = session.sets.filter(s => exerciseKey(s.exercise) === key);
    if (sets.length && (!best || session.startedAt > best.at)) best = { at: session.startedAt, sets };
  }
  return best;
}

/** The last-time set that corresponds to a set number and side, falling back to the last logged set. */
export function lastSetFor(last: LastTime | null, set: number, side: 'L' | 'R' | null): LoggedSet | null {
  if (!last) return null;
  return last.sets.find(s => s.set === set && s.side === side) ?? last.sets[last.sets.length - 1] ?? null;
}
