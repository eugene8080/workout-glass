// Synthetic workout history for the checks, the look comparison and the store screenshots. Every name and
// number is invented. Sessions use the starter program (Legs on Mondays, Push on Tuesdays, Pull on Thursdays,
// Cardio on Saturdays)
// for the six weeks before `today`, in the document shape both the original app and the port read.
import { DEFAULT_PROGRAM_TEXT } from '../src/phone/default-program.js';

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const set = (side, weight, reps, done = true, extra = {}) => ({ side, weight, reps, seconds: null, done, ...extra });
const hold = (side, seconds) => ({ side, weight: null, reps: null, seconds, done: true });
const bar = { type: 'standard', weight: 20, perSide: false };
const barSets = (total, reps, n) => Array.from({ length: n }, () => set(null, total, reps, true, { plates: total - 20 }));
const sided = (weight, reps, n) => Array.from({ length: n * 2 }, (_, i) => set(i % 2 ? 'R' : 'L', weight, reps));

const plain = (weight, reps, n) => Array.from({ length: n }, () => set(null, weight, reps));

function legs(week) {
  return {
    'back-squat': { name: 'Back squat', unit: 'kg', bar, sets: barSets(60 + week * 2.5, 6, 4) },
    'leg-press': { name: 'Leg press', unit: 'kg', sets: plain(100 + week * 5, 10, 3) },
    'bulgarian-split-squat': { name: 'Bulgarian split squat', unit: 'kg', sets: sided(10 + week, 8, 3).map((s, i) => (s.side === 'R' && i === 5 ? { ...s, reps: 7 } : s)) },
    'leg-curl': { name: 'Leg curl', unit: 'kg', sets: plain(30 + week * 2.5, 12, 3) },
    'leg-extension': { name: 'Leg extension', unit: 'kg', sets: plain(30 + week * 2.5, 12, 3) },
    'calf-raise': { name: 'Calf raise', unit: 'kg', sets: plain(40 + week * 2.5, 12, 4) },
  };
}

function push(week) {
  return {
    'bench-press': { name: 'Bench press', unit: 'kg', bar, sets: barSets(40 + week * 2.5, 6, 4) },
    'overhead-press': { name: 'Overhead press', unit: 'kg', bar, sets: barSets(25 + week, 8, 3) },
    'incline-dumbbell-press': { name: 'Incline dumbbell press', unit: 'kg', sets: plain(14 + 2 * Math.floor(week / 2), 10, 3) },
    'lateral-raise': { name: 'Lateral raise', unit: 'kg', sets: plain(6 + Math.floor(week / 3), 15, 3) },
    'triceps-pushdown': { name: 'Triceps pushdown', unit: 'kg', sets: plain(20 + week * 2.5, 12, 3) },
    'push-up': { name: 'Push-up', unit: 'kg', sets: plain(null, 15, 2) },
  };
}

function pull(week) {
  return {
    'romanian-deadlift': { name: 'Romanian deadlift', unit: 'kg', bar, sets: barSets(50 + week * 2.5, 8, 3), pain: week === 2 ? 2 : undefined },
    'bent-over-row': { name: 'Bent-over row', unit: 'kg', bar, sets: barSets(40 + week * 2.5, 8, 3) },
    'pull-up': { name: 'Pull-up', unit: 'kg', sets: plain(null, 6 + Math.floor(week / 2), 3) },
    'lat-pulldown': { name: 'Lat pulldown', unit: 'kg', sets: plain(40 + week * 2.5, 10, 3) },
    'face-pull': { name: 'Face pull', unit: 'kg', sets: plain(15 + week, 15, 3) },
    'barbell-curl': { name: 'Barbell curl', unit: 'kg', sets: plain(20 + week, 10, 3) },
  };
}

function cardio(week) {
  return {
    bike: { name: 'Bike', unit: 'kg', sets: [hold(null, 1200)] },
    'rowing-machine': { name: 'Rowing machine', unit: 'kg', sets: [hold(null, 600)] },
    'treadmill-run': { name: 'Treadmill run', unit: 'kg', sets: [hold(null, 900)] },
    plank: { name: 'Plank', unit: 'kg', sets: [hold(null, 45), hold(null, 45), hold(null, 40 + week)] },
    'side-plank': { name: 'Side plank', unit: 'kg', sets: [hold('L', 30), hold('R', 30), hold('L', 30), hold('R', 25)] },
  };
}

/** { programText, sessions } with six weeks of history before today. */
export function demoData(today = new Date()) {
  const sessions = {};
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let week = 0; week < 6; week++) {
    for (const [weekday, dayId, build] of [[1, 'mon', legs], [2, 'tue', push], [4, 'thu', pull], [6, 'sat', cardio]]) {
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
