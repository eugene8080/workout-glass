// Application controller: owns the data, the active workout and the glasses view; turns glasses gestures
// and phone actions into state-machine transitions; saves after every change; and hands the current
// frame to the display. It has no SDK or DOM dependency: main.ts injects a Platform, tests inject fakes.
import type { Action } from './input.ts';
import { clone, emptyData, type Data, type LoggedSet, type Routine, type Session } from './model.ts';
import { homeOrder } from './plan.ts';
import { buildFrame, finishSummary, MENU_ITEMS, type Frame, type GlassView } from './screens.ts';
import { firstRunData } from './starters.ts';
import { ACTIVE_KEY, DATA_KEY, decodeActive, decodeData, encodeActive, encodeData } from './storage.ts';
import { StateWriter } from './writer.ts';
import {
  completeSet, endWorkout, moveExercise, skipRest, startWorkout, tick, type Active, type Actual,
} from './workout.ts';

export interface Platform {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  /** Root-page exit: Even Hub's system confirmation dialog, shutDownPageContainer(1). */
  exit(): Promise<void>;
  /** Show a frame on the glasses (no-op in the browser preview). */
  render(frame: Frame): void;
}

export type Change = 'data' | 'active' | 'view' | 'storage';

/** Consecutive image failures after which the rest countdown switches to plain text. */
const IMAGE_FAILURE_LIMIT = 3;

export class App {
  data: Data = emptyData();
  active: Active | null = null;
  view: GlassView = { kind: 'home', index: 0 };
  /** Saved data could not be read. Data writes stay off so the stored copy is never overwritten. */
  loadProblems: string[] = [];
  /** The raw stored text behind loadProblems, offered to the user for copying before any reset. */
  unreadableData: string | null = null;
  /** A saved workout that could not be resumed (it is dropped; the session data is not lost). */
  activeProblems: string[] = [];
  storageError = '';
  imageFailures = 0;
  private readonly platform: Platform;
  private readonly dataWriter: StateWriter;
  private readonly activeWriter: StateWriter;
  private readonly listeners = new Set<(change: Change) => void>();

  constructor(platform: Platform) {
    this.platform = platform;
    const settled = (error: unknown | null): void => {
      const message = error === null ? '' : error instanceof Error ? error.message : String(error);
      if (message !== this.storageError) { this.storageError = message; this.emit('storage'); }
    };
    this.dataWriter = new StateWriter(raw => platform.write(DATA_KEY, raw), settled);
    this.activeWriter = new StateWriter(raw => platform.write(ACTIVE_KEY, raw), settled);
  }

  subscribe(listener: (change: Change) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: Change): void {
    for (const listener of this.listeners) listener(change);
  }

  get dataLocked(): boolean {
    return this.loadProblems.length > 0;
  }

  /** Read both keys, run first-run setup or resume, and apply any rest deadline that passed meanwhile. */
  async load(now: number): Promise<void> {
    const [rawData, rawActive] = await Promise.all([this.platform.read(DATA_KEY), this.platform.read(ACTIVE_KEY)]);
    const decoded = decodeData(rawData);
    if (decoded.kind === 'error') {
      this.loadProblems = decoded.problems;
      this.unreadableData = rawData;
      this.view = { kind: 'message', title: 'WORKOUT GLASS', lines: ['Saved data could not be read.', 'Open Workout Glass on your phone', 'to copy it or restore a backup.'] };
      this.render(now);
      return;
    }
    if (decoded.kind === 'empty') this.setData(firstRunData(emptyData()));
    else {
      this.data = decoded.data;
      if (decoded.migrated) this.setData(decoded.data);
    }
    const { active, problems } = decodeActive(rawActive);
    this.activeProblems = problems;
    // A finish whose history write landed but whose active-workout clear did not: do not resume it twice.
    if (active && this.data.history.some(s => s.id === active.id)) this.setActive(null);
    else if (active) {
      this.active = active;
      this.setActive(tick(active, now));
      this.view = { kind: 'workout' };
    }
    this.render(now);
  }

  /** Storage could not be read at all (not merely invalid): block writes and say so on the glasses. */
  failLoad(message: string, now: number): void {
    this.loadProblems = [message];
    this.unreadableData = null;
    this.view = { kind: 'message', title: 'WORKOUT GLASS', lines: ['Saved data could not be read.', 'Close and reopen Workout Glass.', 'Your data was not changed.'] };
    this.emit('view');
    this.render(now);
  }

  setData(next: Data): void {
    if (this.dataLocked) throw new Error('Saved data is unreadable; restore a backup or start over first');
    this.data = next;
    this.dataWriter.enqueue(encodeData(next));
    this.emit('data');
  }

  private setActive(next: Active | null): void {
    if (next === this.active && next !== null) return;
    this.active = next;
    this.activeWriter.enqueue(encodeActive(next));
    this.emit('active');
  }

  private setView(view: GlassView): void {
    this.view = view;
    this.emit('view');
  }

  /** Wait until both keys hold the latest state (used before exit and before a page reload). */
  async flush(): Promise<void> {
    await Promise.allSettled([this.dataWriter.flush(), this.activeWriter.flush()]);
  }

  frame(now: number): Frame {
    return buildFrame({ data: this.data, active: this.active, view: this.view, now, bigDigits: this.imageFailures < IMAGE_FAILURE_LIMIT });
  }

  render(now: number): void {
    this.platform.render(this.frame(now));
  }

  /** Display callbacks: repeated image rejections switch the rest countdown to text. */
  displayResult(ok: boolean, hadImage: boolean): void {
    if (ok && hadImage) this.imageFailures = 0;
    if (!ok && hadImage) this.imageFailures++;
  }

  /** Once a second: end a rest whose deadline passed, then redraw (the display skips unchanged frames). */
  tick(now: number): void {
    if (this.active) {
      const next = tick(this.active, now);
      if (next !== this.active) {
        this.setActive(next);
        if (this.view.kind === 'adjust') this.setView({ kind: 'workout' });
      }
    }
    this.render(now);
  }

  // ---- Workout operations shared by glasses gestures and phone buttons ----

  start(routine: Routine, now: number): void {
    if (this.active) return;
    this.setActive(startWorkout(routine, now));
    this.setView({ kind: 'workout' });
    this.render(now);
  }

  setDone(now: number, actual: Actual = {}): void {
    if (!this.active) return;
    const result = completeSet(this.active, now, actual);
    if (result.kind === 'finished') this.finish(result.session, now);
    else {
      this.setActive(result.active);
      this.setView({ kind: 'workout' });
    }
    this.render(now);
  }

  skipRest(now: number): void {
    if (!this.active) return;
    this.setActive(skipRest(this.active, now));
    this.render(now);
  }

  move(delta: -1 | 1, now: number): void {
    if (!this.active) return;
    this.setActive(moveExercise(this.active, delta, now));
    this.render(now);
  }

  /** End early: save what was done (if anything) and show the summary, or go home. */
  end(now: number): void {
    if (!this.active) return;
    const session = endWorkout(this.active, now);
    if (session) this.finish(session, now);
    else {
      this.setActive(null);
      this.setView({ kind: 'home', index: 0 });
    }
    this.render(now);
  }

  private finish(session: Session, now: number): void {
    // History first, then clear the active workout: load() drops an active record already in history.
    const data = { ...this.data, history: [...this.data.history, session] };
    this.setData(data);
    this.setActive(null);
    this.setView({ kind: 'finish', summary: finishSummary(data, session, now) });
  }

  /** Back to the home screen (phone "Done" button and glasses press on the finish screen). */
  home(now: number): void {
    if (this.active) return;
    this.setView({ kind: 'home', index: 0 });
    this.render(now);
  }

  // ---- Glasses gestures ----

  handle(action: Action, now: number): void {
    if (action === 'exit') { void this.flush(); return; }
    if (action === 'foreground-enter' || action === 'foreground-exit' || action === 'release') return;
    const view = this.view;
    switch (view.kind) {
      case 'message':
        if (action === 'double') void this.exit();
        else this.render(now);
        return;
      case 'finish':
        if (action === 'press' || action === 'up' || action === 'down') this.home(now);
        else if (action === 'double') void this.exit();
        return;
      case 'home': {
        if (action === 'double') { void this.exit(); return; }
        const order = homeOrder(this.data, now);
        if (!order.length) { this.render(now); return; }
        if (action === 'press') this.start(order[((view.index % order.length) + order.length) % order.length], now);
        else if (action === 'up' || action === 'down') {
          this.setView({ kind: 'home', index: (view.index + (action === 'up' ? -1 : 1) + order.length) % order.length });
          this.render(now);
        }
        return;
      }
      case 'menu': {
        if (action === 'double') { this.setView({ kind: 'workout' }); this.render(now); return; }
        if (action === 'up' || action === 'down') {
          const index = (view.index + (action === 'up' ? -1 : 1) + MENU_ITEMS.length) % MENU_ITEMS.length;
          this.setView({ kind: 'menu', index });
          this.render(now);
          return;
        }
        if (action !== 'press') return;
        const item = MENU_ITEMS[view.index];
        if (item === 'Resume') { this.setView({ kind: 'workout' }); this.render(now); }
        else if (item === 'End workout') this.end(now);
        else { this.setView({ kind: 'workout' }); this.render(now); void this.exit(); }
        return;
      }
      case 'adjust': {
        const active = this.active;
        if (!active || active.phase !== 'set') { this.setView({ kind: 'workout' }); this.render(now); return; }
        const exercise = active.routine.exercises[active.position.exercise];
        const step = exercise.mode === 'reps' ? 1 : 5;
        const max = exercise.mode === 'reps' ? 200 : 3600;
        if (action === 'up' || action === 'down') {
          const value = Math.min(max, Math.max(0, view.value + (action === 'up' ? step : -step)));
          this.setView({ kind: 'adjust', value });
          this.render(now);
        } else if (action === 'press') {
          this.setDone(now, exercise.mode === 'reps' ? { reps: view.value } : { seconds: view.value });
        } else if (action === 'double') { this.setView({ kind: 'workout' }); this.render(now); }
        return;
      }
      case 'workout': {
        const active = this.active;
        if (!active) { this.setView({ kind: 'home', index: 0 }); this.render(now); return; }
        if (action === 'double') { this.setView({ kind: 'menu', index: 0 }); this.render(now); return; }
        if (action === 'up' || action === 'down') { this.move(action === 'up' ? -1 : 1, now); return; }
        if (active.phase === 'rest') {
          if (action === 'press') this.skipRest(now);
          return;
        }
        if (action === 'press') this.setDone(now);
        else if (action === 'hold') {
          const exercise = active.routine.exercises[active.position.exercise];
          const open = !active.logged.some(s => s.exerciseIndex === active.position.exercise && s.step === active.position.step);
          if (open) { this.setView({ kind: 'adjust', value: exercise.target }); this.render(now); }
        }
        return;
      }
    }
  }

  private async exit(): Promise<void> {
    // Give pending saves a moment; the system dialog may close the WebView right after.
    await Promise.race([this.flush(), new Promise(resolve => setTimeout(resolve, 1500))]);
    await this.platform.exit();
  }

  // ---- Phone-side data operations ----

  /** Replace a logged set's values in a saved session (History edit on the phone). */
  editLoggedSet(sessionId: string, index: number, patch: Partial<Pick<LoggedSet, 'reps' | 'seconds' | 'weight'>>): void {
    const history = this.data.history.map(session => {
      if (session.id !== sessionId) return session;
      const sets = session.sets.map((set, i) => i === index ? { ...set, ...patch } : set);
      return { ...session, sets };
    });
    this.setData({ ...this.data, history });
  }

  deleteSession(sessionId: string): void {
    this.setData({ ...this.data, history: this.data.history.filter(s => s.id !== sessionId) });
  }

  /** Replace all data from a validated backup. Refused while a workout runs, to keep indices valid. */
  replaceData(next: Data, now: number): void {
    if (this.active) throw new Error('End the current workout before importing');
    // A successful import also resolves an unreadable-data state.
    this.loadProblems = [];
    this.unreadableData = null;
    this.setData(clone(next));
    this.setView({ kind: 'home', index: 0 });
    this.render(now);
  }

  /** Explicit "start over" after unreadable data: the user has been offered the raw text first. */
  startOver(now: number): void {
    this.loadProblems = [];
    this.unreadableData = null;
    this.setData(firstRunData(emptyData()));
    this.setView({ kind: 'home', index: 0 });
    this.render(now);
  }
}
