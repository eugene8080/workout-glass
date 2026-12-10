// Synthetic demo data for simulator screenshots: invented routines and numbers, dated relative to now.
import { STARTERS, copyStarter } from '../src/starters.ts';
import { emptyData } from '../src/model.ts';
import { weekStart, weekdayIndex } from '../src/plan.ts';
import { exportDocument } from '../src/storage.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Logged sets for one past session of a routine, a little lighter than today's targets. */
function pastSets(routine, startedAt) {
  const sets = [];
  let at = startedAt;
  routine.exercises.forEach((exercise, exerciseIndex) => {
    const steps = exercise.sets * (exercise.eachSide ? 2 : 1);
    for (let step = 0; step < steps; step++) {
      at += 90_000;
      sets.push({
        exerciseIndex, step, exercise: exercise.name,
        set: exercise.eachSide ? Math.floor(step / 2) + 1 : step + 1,
        side: exercise.eachSide ? (step % 2 ? 'R' : 'L') : null,
        mode: exercise.mode,
        reps: exercise.mode === 'reps' ? exercise.target : null,
        seconds: exercise.mode === 'seconds' ? exercise.target : null,
        weight: exercise.weight === null ? null : Math.max(0, exercise.weight - 2),
        unit: exercise.unit, at,
      });
    }
  });
  return { sets, finishedAt: at + 60_000 };
}

export function demoBackup(now = Date.now()) {
  const [a, b, quick] = STARTERS.map(s => copyStarter(s, 'kg'));
  const plan = [null, null, null, null, null, null, null];
  // Today runs Full body A, so the home screen reads "Today: Full body A".
  const today = weekdayIndex(now);
  plan[today] = a.id;
  plan[(today + 2) % 7] = b.id;
  plan[(today + 4) % 7] = a.id;
  const history = [];
  const add = (routine, startedAt, n) => {
    const { sets, finishedAt } = pastSets(routine, startedAt);
    history.push({ id: `wk-demo${n}`, routineId: routine.id, routineName: routine.name, startedAt, finishedAt, sets });
  };
  // Two earlier weeks on target (3 each), and one session earlier this week: "Week 1/3", streak 2.
  const thisWeek = weekStart(now);
  let n = 0;
  for (const weeksAgo of [2, 1]) {
    for (const day of [0, 2, 4]) add(day === 2 ? b : a, thisWeek - weeksAgo * 7 * DAY + day * DAY + 18 * HOUR, ++n);
  }
  const earlier = now - thisWeek > 30 * HOUR ? now - DAY - 2 * HOUR : now - 3 * HOUR;
  add(b, earlier, ++n);
  const data = { ...emptyData(), routines: [a, b, quick], plan, history };
  return exportDocument(data, now, 'demo');
}
