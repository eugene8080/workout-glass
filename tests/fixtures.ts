// Synthetic test data only: invented routines and numbers.
import { emptyData, type Data, type Routine, type Session } from '../src/model.ts';

/** 2026-03-02 is a Monday; local-time constructors keep week maths independent of the test machine's zone. */
export const MONDAY_9AM = new Date(2026, 2, 2, 9, 0, 0).getTime();
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

export function sampleRoutine(): Routine {
  return {
    id: 'rt-sample',
    name: 'Test day',
    exercises: [
      { id: 'ex-a', name: 'Goblet squat', sets: 2, mode: 'reps', target: 10, weight: 16, unit: 'kg', rest: 60, eachSide: false },
      { id: 'ex-b', name: 'One-arm row', sets: 1, mode: 'reps', target: 8, weight: 12, unit: 'kg', rest: 45, eachSide: true },
      { id: 'ex-c', name: 'Plank', sets: 1, mode: 'seconds', target: 30, weight: null, unit: 'kg', rest: 30, eachSide: false },
    ],
  };
}

export function sampleData(): Data {
  const routine = sampleRoutine();
  return { ...emptyData(), routines: [routine], plan: [routine.id, null, null, null, null, null, null] };
}

export function session(id: string, startedAt: number, sets: Session['sets'] = []): Session {
  return { id, routineId: 'rt-sample', routineName: 'Test day', startedAt, finishedAt: startedAt + 30 * MINUTE, sets };
}
