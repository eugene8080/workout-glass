// Text formats shared by the glasses and the phone page. Only glyphs present in the G2 firmware font
// are used (checked with @evenrealities/pretext): × · ▶ — and ASCII. No emoji, no check marks.
import type { Exercise, LoggedSet, Side, Unit } from './model.ts';

export const TIMES = '×';
export const DOT = '·';

/** 20, 17.5 or 2.25 — no trailing zeros. */
export function number(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function weightText(weight: number | null, unit: Unit): string {
  return weight === null ? 'bodyweight' : `${number(weight)} ${unit}`;
}

function amount(mode: Exercise['mode'], reps: number | null, seconds: number | null, weight: number | null, unit: Unit): string {
  if (mode === 'reps') {
    const r = reps ?? 0;
    return weight === null ? `${r} reps` : `${r} ${TIMES} ${number(weight)} ${unit}`;
  }
  const s = seconds ?? 0;
  return weight === null ? `${s} s hold` : `${s} s ${TIMES} ${number(weight)} ${unit}`;
}

/** Target for one set: "10 × 20 kg", "L 10 × 20 kg", "12 reps", "30 s hold". */
export function targetText(exercise: Exercise, side: Side = null): string {
  const value = amount(exercise.mode, exercise.mode === 'reps' ? exercise.target : null,
    exercise.mode === 'seconds' ? exercise.target : null, exercise.weight, exercise.unit);
  return side ? `${side} ${value}` : value;
}

/** A logged set in the same style. */
export function loggedText(set: LoggedSet, withSide = true): string {
  const value = amount(set.mode, set.reps, set.seconds, set.weight, set.unit);
  return withSide && set.side ? `${set.side} ${value}` : value;
}

/** Plan summary for the phone: "3 × 10 × 20 kg", "2 × 30 s hold each side". */
export function prescriptionText(exercise: Exercise): string {
  return `${exercise.sets} ${TIMES} ${targetText(exercise)}${exercise.eachSide ? ' each side' : ''}`;
}

/** m:ss, or h:mm:ss past an hour. */
export function clockText(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** "42 min" or "1 h 05 min" for durations. */
export function minutesText(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Wed 10 Dec" in local time, independent of the WebView's locale data. */
export function dayText(at: number): string {
  const d = new Date(at);
  return `${DAY[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]}`;
}

/** "Wed 10 Dec 2026, 18:05" for history rows. */
export function dateTimeText(at: number): string {
  const d = new Date(at);
  return `${dayText(at)} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}
