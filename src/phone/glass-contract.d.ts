export type Values = { reps: number | null; seconds: number | null; weight: number | null; unit: 'kg' | 'lb' | 'cm' | null };
/** One set of the selected exercise: logged values when done, else the target or prefill the phone shows. */
export type GlassSet = Values & { side: 'L' | 'R' | null; done: boolean };
export type GlassTimer = { key: 'both' | 'L' | 'R'; exerciseId: string; name: string; setNumber: number; holdUntil: number | null; restUntil: number | null; holdFrom?: number | null };
export type Snapshot = { schemaVersion: 1; version: number; runId: string | null; gym: { startedAt: number; finishedAt: number | null } | null;
  selection: { sessionId: string; workout: string; exerciseId: string; name: string; setNumber: number; setCount: number; side: 'L' | 'R' | null; completed: boolean; kind: 'reps' | 'hold' | 'checklist'; target: Values; logged: Values; next: string | null; sets: GlassSet[]; current: number | null } | null;
  timers: GlassTimer[]; pendingLog: boolean; updatedAt: number };
export const GLASS_SCHEMA: 1;
export const GLASS_STALE_MS: number;
export const MAX_SETS: number;
export function validateSnapshot(input: unknown): Snapshot;
export function timerPhase(timer: GlassTimer, now: number): { phase: 'HOLD' | 'REST' | 'DONE'; until: number | null };
