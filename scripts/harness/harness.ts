// Glasses-only check page for the Even Hub simulator. It runs the real glasses modules (src/glass: loop,
// input, panels, native transport, writer) against a small synthetic workout, so scripts/check-simulator.mjs
// can test drawing, gestures, timers and the exit before the full app is wired in. It is not shipped:
// `npm run build` and `npm run pack` do not include it.
//
// The long-press and swipe rules here mirror the app's (see README, "Glasses gestures"); rests are 5 s and
// holds 4 s so a simulator run takes seconds. All names and numbers are invented. The first exercise has a long
// name, so the run can check that it is cut before the top-centre timer (1.1.3). At the end, the run shows the
// two set-list fold cases (1.1.4) through window.__wg.showFoldCase.
import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';
import { GlassLoop, exitWithDialog, type GlassSource } from '../../src/glass/loop.ts';
import { NativeWriter } from '../../src/glass/writer.ts';
import { nativeTransport } from '../../src/glass/native.ts';
import { workoutPanels, type HintAction, type Selection, type Snapshot, type Timer } from '../../src/glass/panels.ts';
import type { RawEvent } from '../../src/glass/input.ts';

const REST_MS = 5_000;
const HOLD_S = 4;
type Kind = Selection['kind'];
type WorkSet = { side: 'L' | 'R' | null; done: boolean };
type Exercise = { id: string; name: string; kind: Kind; reps: number | null; seconds: number | null; weight: number | null; sets: WorkSet[] };

const sided = (n: number): WorkSet[] => Array.from({ length: n * 2 }, (_, i) => ({ side: i % 2 ? 'R' : 'L', done: false }));
const plain = (n: number): WorkSet[] => Array.from({ length: n }, () => ({ side: null, done: false }));
const exercises: Exercise[] = [
  { id: 'goblet-squat', name: 'Single-leg Romanian deadlift with a pause', kind: 'reps', reps: 10, seconds: null, weight: 16, sets: plain(2) },
  { id: 'side-plank', name: 'Side plank', kind: 'hold', reps: null, seconds: HOLD_S, weight: null, sets: sided(1) },
  { id: 'split-squat', name: 'Bulgarian split squat', kind: 'reps', reps: 8, seconds: null, weight: 10, sets: sided(1) },
];
const snapshot: Snapshot = { gym: null, selection: null, timers: [] };
let index = 0;
let presses = 0;
const listeners = new Set<() => void>();
const changed = (): void => { select(); for (const fn of listeners) fn(); };

const keyOf = (set: WorkSet): Timer['key'] => set.side ?? 'both';
const nextUndone = (ex: Exercise): number => ex.sets.findIndex(s => !s.done);
const allDone = (): boolean => exercises.every(ex => ex.sets.every(s => s.done));

function select(): void {
  const ex = exercises[index];
  let i = nextUndone(ex);
  if (i < 0) i = ex.sets.length - 1;
  const set = ex.sets[i];
  const same = ex.sets.filter(s => s.side === set.side);
  snapshot.selection = {
    sessionId: '2026-12-10_thu', workout: 'Check workout', exerciseId: ex.id, name: ex.name,
    setNumber: same.indexOf(set) + 1, setCount: same.length, side: set.side, completed: set.done, kind: ex.kind,
    target: { reps: ex.reps, seconds: ex.seconds, weight: ex.weight, unit: ex.weight ? 'kg' : null },
    logged: { reps: set.done ? ex.reps : null, seconds: set.done ? ex.seconds : null, weight: ex.weight, unit: ex.weight ? 'kg' : null },
    next: exercises[index + 1]?.name ?? null,
    sets: ex.sets.map(s => ({ side: s.side, done: s.done, reps: ex.reps, seconds: ex.seconds, weight: ex.weight, unit: ex.weight ? 'kg' : null })),
    current: i,
  };
}

function setTimer(timer: Timer | null, key: Timer['key']): void {
  snapshot.timers = snapshot.timers.filter(t => t.key !== key);
  if (timer) snapshot.timers = [...snapshot.timers, timer].sort((a, b) => a.key.localeCompare(b.key));
}

function finishSet(ex: Exercise, set: WorkSet, at: number): void {
  set.done = true;
  const more = ex.sets.some(s => !s.done && s.side === set.side);
  setTimer(more ? { key: keyOf(set), exerciseId: ex.id, name: ex.name, setNumber: 1, holdUntil: null, restUntil: at + REST_MS } : null, keyOf(set));
}

/** What a long press does now, as the app's glassAction() decides it (1.1.2). */
function actionNow(now: number): HintAction | null {
  if (allDone()) return snapshot.gym && snapshot.gym.finishedAt === null ? 'finish' : null;
  const ex = exercises[index];
  const i = nextUndone(ex);
  if (i < 0) return 'next';
  const live = snapshot.timers.find(t => t.key === keyOf(ex.sets[i]));
  if (live?.restUntil && now < live.restUntil && !(live.holdUntil && now < live.holdUntil)) return 'skip';
  if (ex.kind === 'hold' && !(live?.holdUntil && now < live.holdUntil)) return 'start';
  return 'done';
}

const source: GlassSource = {
  panels: (now, flash) => workoutPanels(snapshot, now, { allDone: allDone(), hint: actionNow(now), flash }),
  hold() {
    presses++;
    const now = Date.now();
    if (allDone()) {
      if (snapshot.gym && snapshot.gym.finishedAt === null) { snapshot.gym = { ...snapshot.gym, finishedAt: now }; snapshot.timers = []; }
      changed();
      return;
    }
    const ex = exercises[index];
    const i = nextUndone(ex);
    if (i < 0) { index = exercises.findIndex(e => nextUndone(e) >= 0); changed(); return; }
    snapshot.gym ??= { startedAt: now, finishedAt: null };
    const set = ex.sets[i];
    const live = snapshot.timers.find(t => t.key === keyOf(set));
    if (live?.holdUntil && now < live.holdUntil) finishSet(ex, set, now);          // end the hold early
    else if (live?.restUntil && now < live.restUntil) setTimer(null, keyOf(set));   // skip the rest
    else if (ex.kind === 'hold') setTimer({ key: keyOf(set), exerciseId: ex.id, name: ex.name, setNumber: 1, holdUntil: now + HOLD_S * 1000, restUntil: null, holdFrom: now }, keyOf(set));
    else finishSet(ex, set, now);
    changed();
  },
  swipe(direction) {
    index = Math.max(0, Math.min(exercises.length - 1, index + direction));
    changed();
  },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

/**
 * 1.1.4: the brief's two set-list fold cases, for simulator captures. Each replaces the workout with one exercise
 * at that point, with the gym 25 minutes in and a 90 s rest running for the set just done, as in a real workout.
 */
const FOLD_CASES = {
  // One-sided, 4 sets a side, on set 3 L: 1L, 1R, 2L, 2R done. 8 lines, one too many.
  'one-sided': { exercise: { id: 'reverse-lunge', name: 'Reverse lunge', kind: 'reps', reps: 10, seconds: null, weight: 20, sets: sided(4) }, done: 4 },
  // Two-sided, 9 sets, on set 7: sets 1 to 6 done. 9 lines, two too many.
  'two-sided': { exercise: { id: 'deadlift', name: 'Deadlift', kind: 'reps', reps: 5, seconds: null, weight: 70, sets: plain(9) }, done: 6 },
} satisfies Record<string, { exercise: Exercise; done: number }>;
type FoldCase = keyof typeof FOLD_CASES;

function showFoldCase(name: FoldCase): void {
  const { exercise, done } = FOLD_CASES[name];
  const ex: Exercise = { ...exercise, sets: exercise.sets.map((set, i) => ({ ...set, done: i < done })) };
  exercises.splice(0, exercises.length, ex);
  index = 0;
  const now = Date.now();
  snapshot.gym = { startedAt: now - 25 * 60_000, finishedAt: null };
  snapshot.timers = [];
  const last = ex.sets[done - 1];
  setTimer({ key: keyOf(last), exerciseId: ex.id, name: ex.name, setNumber: 1, holdUntil: null, restUntil: now + 90_000 }, keyOf(last));
  changed();
}

/** On each tick: a hold whose countdown ended ticks its set and starts the rest, as the app does. */
function onTick(now: number): void {
  for (const timer of snapshot.timers) {
    if (timer.holdUntil === null || now < timer.holdUntil) continue;
    const ex = exercises.find(e => e.id === timer.exerciseId)!;
    const set = ex.sets.find(s => !s.done && keyOf(s) === timer.key);
    if (set) { finishSet(ex, set, timer.holdUntil); changed(); }
  }
  render();
}

const status = document.getElementById('status')!;
function render(): void {
  status.textContent = JSON.stringify({ index, presses, allDone: allDone(), gym: snapshot.gym, timers: snapshot.timers.map(t => t.key),
    sets: exercises.map(e => e.sets.map(s => (s.done ? 1 : 0)).join('')) });
}

async function boot(): Promise<void> {
  select();
  const bridge = await waitForEvenAppBridge();
  let acks = 0;
  const writer = new NativeWriter(nativeTransport(bridge), () => { acks++; }, error => console.error('display', error));
  const loop = new GlassLoop({ source, writer, exit: exitWithDialog(bridge), onTick, log: (kind, detail) => console.info('[harness]', kind, detail ?? '') });
  bridge.onEvenHubEvent(event => { loop.handle(event as unknown as RawEvent); });
  loop.start();
  (window as unknown as { __wg: unknown }).__wg = {
    state: () => ({ index, presses, allDone: allDone(), acks, ticks: loop.ticks, holds: loop.holds, flashing: loop.flashing, action: actionNow(Date.now()), snapshot: structuredClone(snapshot),
      sets: exercises.map(e => e.sets.map(s => s.done)), panels: source.panels(Date.now(), loop.flashing) }),
    showFoldCase,
  };
  render();
}

void boot().catch(error => { status.textContent = `Start failed: ${error instanceof Error ? error.message : String(error)}`; });
