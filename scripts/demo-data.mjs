// Synthetic workout history for the checks, the look comparison and the store screenshots. Every name and
// number is invented. Sessions use the starter program (Full body A on Mondays, Full body B on Thursdays)
// for the six weeks before `today`, in the document shape both the original app and the port read.
import { DEFAULT_PROGRAM_TEXT } from '../src/phone/default-program.js';

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const set = (side, weight, reps, done = true, extra = {}) => ({ side, weight, reps, seconds: null, done, ...extra });
const hold = (side, seconds) => ({ side, weight: null, reps: null, seconds, done: true });
const bar = { type: 'standard', weight: 20, perSide: false };
const barSets = (total, reps, n) => Array.from({ length: n }, () => set(null, total, reps, true, { plates: total - 20 }));
const sided = (weight, reps, n) => Array.from({ length: n * 2 }, (_, i) => set(i % 2 ? 'R' : 'L', weight, reps));

function fullBodyA(week) {
  return {
    'back-squat': { name: 'Back squat', unit: 'kg', bar, sets: barSets(60 + week * 2.5, 5, 3) },
    'bench-press': { name: 'Bench press', unit: 'kg', bar, sets: barSets(40 + week * 2.5, 8, 3) },
    'bent-over-row': { name: 'Bent-over row', unit: 'kg', bar, sets: barSets(40 + week * 2.5, 8, 3) },
    plank: { name: 'Plank', unit: 'kg', sets: [hold(null, 30), hold(null, 30), hold(null, 35)] },
    bike: { name: 'Bike', unit: 'kg', sets: [hold(null, 600)] },
  };
}

function fullBodyB(week) {
  return {
    'romanian-deadlift': { name: 'Romanian deadlift', unit: 'kg', bar, sets: barSets(50 + week * 2.5, 8, 3), pain: week === 2 ? 2 : undefined },
    'overhead-press': { name: 'Overhead press', unit: 'kg', bar, sets: barSets(25 + week, 8, 3) },
    'bulgarian-split-squat': { name: 'Bulgarian split squat', unit: 'kg', sets: sided(10 + week, 8, 3).map((s, i) => (s.side === 'R' && i === 5 ? { ...s, reps: 7 } : s)) },
    'single-leg-calf-raise': { name: 'Single-leg calf raise', unit: 'kg', sets: sided(null, 12, 2) },
    'side-plank': { name: 'Side plank', unit: 'kg', sets: [hold('L', 30), hold('R', 30), hold('L', 30), hold('R', 25)] },
    'glute-bridge': { name: 'Glute bridge', unit: 'kg', sets: [set(null, null, 12), set(null, null, 12), set(null, null, 12)] },
  };
}

/** { programText, sessions } with six weeks of history before today. */
export function demoData(today = new Date()) {
  const sessions = {};
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let week = 0; week < 6; week++) {
    for (const [weekday, dayId, build] of [[1, 'mon', fullBodyA], [4, 'thu', fullBodyB]]) {
      const d = new Date(start);
      d.setDate(d.getDate() - ((d.getDay() - weekday + 7) % 7) - (5 - week) * 7);
      if (iso(d) >= iso(start)) continue;
      const date = iso(d);
      const exercises = build(week);
      for (const log of Object.values(exercises)) if (log.pain === undefined) delete log.pain;
      sessions[`${date}_${dayId}`] = { id: `${date}_${dayId}`, date, dayId, updatedAt: d.getTime() + 3_600_000, exercises };
      if (dayId === 'mon') {
        sessions[`${date}_body`] = { id: `${date}_body`, date, dayId: 'body', bodyWeight: 78.4 - week * 0.3, unit: 'kg', exercises: {}, updatedAt: d.getTime() };
      }
    }
  }
  return { programText: DEFAULT_PROGRAM_TEXT, programUpdatedAt: start.getTime() - 50 * 864e5, sessions, media: {}, prefs: { unit: 'kg', rest: 90, viewUnit: null, painLimit: 3 } };
}

/** localStorage entries for the port's browser preview (the same layout as the Even app storage). */
export function portStorage(data, appearance = { mode: 'light', style: 'mono' }) {
  const months = {};
  for (const [id, s] of Object.entries(data.sessions)) (months[id.slice(0, 7)] ??= {})[id] = s;
  return {
    'wg:meta': JSON.stringify({ app: 'workout-glass', schema: 1, generation: 1, months: Object.keys(months).sort(), updatedAt: 1 }),
    'wg:1:program': JSON.stringify({ text: data.programText, updatedAt: data.programUpdatedAt }),
    'wg:1:prefs': JSON.stringify({ ...data.prefs, updatedAt: 1 }),
    'wg:1:media': JSON.stringify({}),
    ...Object.fromEntries(Object.entries(months).map(([m, bucket]) => [`wg:1:s:${m}`, JSON.stringify(bucket)])),
    'wg:device': JSON.stringify({ appearance }),
  };
}

/** localStorage entries for the original app in its local mode (no API). */
export function originalStorage(data, appearance = { mode: 'light', style: 'mono' }) {
  return {
    'workout-app:v1': JSON.stringify({ programText: data.programText, programUpdatedAt: data.programUpdatedAt, sessions: data.sessions, media: {}, prefs: null, phases: null }),
    'workout-app:prefs': JSON.stringify({ unit: 'kg', rest: 90, viewUnit: null, painLimit: 3, bfr: false }),
    'wl.appearance': JSON.stringify(appearance),
  };
}
