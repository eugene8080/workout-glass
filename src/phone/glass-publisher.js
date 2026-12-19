import { validateSnapshot } from './glass-contract.js';
import { iso } from './util.js';

// The glasses' display state: the gym clock, the selected set and the rest/hold timers.
//
// Port note: the original published this snapshot to a server, and the glasses app (Workout Glass 0.2.1)
// polled it over the network. Here the phone page and the glasses display run in the same WebView, so the
// snapshot goes straight to the display (subscribe) and is saved in the Even app's storage so a restarted
// app shows the same set and gym clock. As in the original, timer callbacks cannot survive the page being
// closed, so timers saved by a closed page are cancelled on the next start.

const blank = () => ({ schemaVersion: 1, version: 1, runId: null, gym: null, selection: null,
  timers: [], pendingLog: false, updatedAt: Date.now() });

// crypto.randomUUID needs a secure context; getRandomValues works on any origin the Even app uses.
const newRunId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');

export class GlassPublisher {
  /** @param {{ load(): unknown, save(snapshot: object): void }} storage */
  constructor(storage, changed = () => {}) {
    this.storage = storage; this.changed = changed; this.enabled = true; this.owner = true;
    this.status = ''; this.version = 0; this.snapshot = blank(); this.listeners = new Set();
    try {
      const saved = storage.load();
      if (saved) { this.snapshot = validateSnapshot(saved); this.version = saved.version; }
    } catch { this.status = 'The saved glasses state was not valid and has been reset.'; }
    this.orphaned = this.snapshot.timers.length > 0;
    // Callbacks are not recoverable after page death. Keep the gym clock and selection, cancel the timers.
    this.snapshot.timers = [];
  }
  async init() { if (this.orphaned) this.change(() => {}); }
  /** Called with the new snapshot after every change. Returns an unsubscribe function. */
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  change(mutate) {
    mutate(this.snapshot);
    this.snapshot.pendingLog = false;
    this.snapshot.version = ++this.version; this.snapshot.updatedAt = Date.now();
    this.snapshot = validateSnapshot(this.snapshot);
    try { this.storage.save(this.snapshot); }
    catch { this.status = 'The glasses state could not be saved on this phone.'; }
    this.changed();
    for (const listener of this.listeners) listener(this.snapshot);
  }
  get gymToday() {
    const gym = this.snapshot.gym;
    return gym && iso(new Date(gym.startedAt)) === iso(new Date()) ? gym : null;
  }
  get gymActive() { return this.gymToday?.finishedAt === null; }
  start() { this.orphaned = false; this.change(s => { s.runId = newRunId(); s.gym = { startedAt: Date.now(), finishedAt: null }; s.timers = []; s.selection = null; }); }
  /** Start the gym clock without clearing the selection: the first set ticked starts it. */
  ensureStarted() {
    if (this.gymActive) return false;
    const expired = this.snapshot.gym && !this.gymToday;
    this.change(s => {
      if (expired) s.timers = [];
      s.runId = newRunId();
      s.gym = { startedAt: Date.now(), finishedAt: null };
    });
    return true;
  }
  finish() { this.change(s => { if (s.gym) s.gym.finishedAt = Math.max(Date.now(), s.gym.startedAt); s.timers = []; }); }
}
