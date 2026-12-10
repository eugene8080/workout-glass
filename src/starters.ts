// Generic starter routines. They are invented examples, not training or medical advice:
// the user copies one and edits names, loads and rest to suit themselves.
import { newId, type Data, type Exercise, type Routine, type Unit } from './model.ts';

interface StarterExercise {
  name: string;
  sets: number;
  mode: 'reps' | 'seconds';
  target: number;
  /** Load in kg; converted to a round lb figure when the user's unit is lb. null = bodyweight. */
  kg: number | null;
  rest: number;
  eachSide?: boolean;
}

export interface Starter {
  key: string;
  name: string;
  summary: string;
  exercises: StarterExercise[];
}

export const STARTERS: readonly Starter[] = [
  {
    key: 'full-body-a',
    name: 'Full body A',
    summary: 'Squat, push, pull and a plank hold',
    exercises: [
      { name: 'Goblet squat', sets: 3, mode: 'reps', target: 10, kg: 16, rest: 90 },
      { name: 'Push-up', sets: 3, mode: 'reps', target: 10, kg: null, rest: 60 },
      { name: 'One-arm row', sets: 3, mode: 'reps', target: 10, kg: 14, rest: 60, eachSide: true },
      { name: 'Romanian deadlift', sets: 3, mode: 'reps', target: 8, kg: 30, rest: 90 },
      { name: 'Plank', sets: 2, mode: 'seconds', target: 30, kg: null, rest: 45 },
    ],
  },
  {
    key: 'full-body-b',
    name: 'Full body B',
    summary: 'Lunge, press, pulldown and a side plank',
    exercises: [
      { name: 'Reverse lunge', sets: 3, mode: 'reps', target: 8, kg: 10, rest: 60, eachSide: true },
      { name: 'Dumbbell bench press', sets: 3, mode: 'reps', target: 10, kg: 16, rest: 90 },
      { name: 'Lat pulldown', sets: 3, mode: 'reps', target: 12, kg: 35, rest: 75 },
      { name: 'Glute bridge', sets: 3, mode: 'reps', target: 12, kg: null, rest: 60 },
      { name: 'Side plank', sets: 2, mode: 'seconds', target: 20, kg: null, rest: 30, eachSide: true },
    ],
  },
  {
    key: 'quick-20',
    name: 'Quick 20',
    summary: 'Five bodyweight moves for a short day',
    exercises: [
      { name: 'Bodyweight squat', sets: 2, mode: 'reps', target: 15, kg: null, rest: 45 },
      { name: 'Incline push-up', sets: 2, mode: 'reps', target: 12, kg: null, rest: 45 },
      { name: 'Step-up', sets: 2, mode: 'reps', target: 10, kg: null, rest: 45, eachSide: true },
      { name: 'Dead bug', sets: 2, mode: 'reps', target: 10, kg: null, rest: 30 },
      { name: 'Wall sit', sets: 2, mode: 'seconds', target: 30, kg: null, rest: 45 },
    ],
  },
];

/** Round a kg load to the nearest 5 lb (a common dumbbell and plate step). */
export function kgToRoundLb(kg: number): number {
  return Math.max(5, Math.round((kg * 2.20462) / 5) * 5);
}

/** Make an editable copy of a starter with fresh ids, in the user's unit. */
export function copyStarter(starter: Starter, unit: Unit, name = starter.name): Routine {
  const exercises: Exercise[] = starter.exercises.map(e => ({
    id: newId('ex'),
    name: e.name,
    sets: e.sets,
    mode: e.mode,
    target: e.target,
    weight: e.kg === null ? null : unit === 'kg' ? e.kg : kgToRoundLb(e.kg),
    unit,
    rest: e.rest,
    eachSide: e.eachSide ?? false,
  }));
  return { id: newId('rt'), name, exercises };
}

/**
 * First-run data: copies of Full body A and B, planned Monday/Wednesday/Friday, so the glasses can run
 * a workout before the user edits anything. The user can rename, change or delete them.
 */
export function firstRunData(base: Data): Data {
  const a = copyStarter(STARTERS[0], base.settings.unit);
  const b = copyStarter(STARTERS[1], base.settings.unit);
  return { ...base, routines: [a, b], plan: [a.id, null, b.id, null, a.id, null, null] };
}
