// The glasses loop: draws the four corner panels once a second and turns glasses gestures into actions.
//
// Tick timing is Workout Glass 0.2.1's (proven for 15 minutes on G2 with the phone locked): WebView timers
// (and the SDK's timer shim) can fire a little early or very late, so each tick is scheduled from the end
// of the previous one against a monotonic due time. An early callback waits for the rest of the second; a
// late one draws once with the current wall clock, because every countdown is computed from an absolute
// deadline. There is never a burst of catch-up ticks after the WebView was suspended.
//
// Gestures (Even Hub event routing, see input.ts): press and swipes go to the source (the workout); a
// double press closes the app with bridge.shutDownPageContainer(1), which shows the system's exit dialog.
// The glasses have one page, so every double press is a double press on the root page (a review rule).
import { toAction, type Action, type RawEvent } from './input.ts';
import { encodePanels } from './panels.ts';

export const TICK_MS = 1000;
/** shutDownPageContainer exit mode 1: the host shows its exit dialog and the wearer decides. */
export const EXIT_WITH_DIALOG = 1;
/** How long a double press waits for queued saves before it asks the host to exit. */
export const EXIT_FLUSH_GRACE_MS = 500;

/** What the glasses show and what the gestures do. The phone app implements it. */
export interface GlassSource {
  panels(now: number): string[];
  press(): void;
  swipe(direction: -1 | 1): void;
  /** Called after anything changes what the glasses show. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** The part of NativeWriter the loop uses. */
export interface PanelWriter {
  tick(content: string, monotonicMs: number): Promise<boolean>;
  invalidate(): void;
  waitMs(monotonicMs: number): number;
  readonly busy: boolean;
}
/** How soon a draw blocked by a write still in flight is tried again. */
export const BUSY_RETRY_MS = 100;

export interface Clock {
  now(): number;
  monotonic(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  monotonic: () => performance.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The minimal bridge call the exit needs, so tests can check the exact argument. */
export interface ExitBridge { shutDownPageContainer(exitMode?: number): Promise<boolean> }
export const exitWithDialog = (bridge: ExitBridge) => (): Promise<boolean> => bridge.shutDownPageContainer(EXIT_WITH_DIALOG);

export interface LoopOptions {
  source: GlassSource;
  /** Null in the browser preview: nothing is drawn, gestures still work through handle(). */
  writer: PanelWriter | null;
  exit: () => Promise<unknown>;
  /** Save everything before the app may be closed (foreground exit, system exit, double press). */
  flush?: () => Promise<unknown>;
  /** Runs on every tick, before drawing (the phone page's own once-a-second work). */
  onTick?: (now: number) => void;
  log?: (kind: string, detail?: string) => void;
  clock?: Clock;
}

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error);

export class GlassLoop {
  private readonly options: LoopOptions;
  private readonly clock: Clock;
  private tickHandle: unknown = null;
  private soonHandle: unknown = null;
  private running = false;
  private unsubscribe: (() => void) | null = null;
  /** Ticks run so far, for the checks. */
  ticks = 0;

  constructor(options: LoopOptions) {
    this.options = options;
    this.clock = options.clock ?? systemClock;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.unsubscribe = this.options.source.subscribe(() => this.drawSoon());
    this.tick();
    this.scheduleNextTick();
  }

  stop(): void {
    this.running = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.tickHandle !== null) this.clock.clearTimeout(this.tickHandle);
    if (this.soonHandle !== null) this.clock.clearTimeout(this.soonHandle);
    this.tickHandle = this.soonHandle = null;
  }

  /** Map one raw Even Hub event and act on it. Returns the action, or null for events that are not gestures. */
  handle(event: RawEvent): Action | null {
    const action = toAction(event);
    if (!action) return null;
    try {
      switch (action) {
        case 'press': this.options.source.press(); break;
        case 'up': this.options.source.swipe(-1); break;
        case 'down': this.options.source.swipe(1); break;
        case 'double': {
          this.options.log?.('exit-requested');
          // Give queued saves a moment to finish, but never let a stalled storage call block the exit.
          const grace = new Promise<void>(resolve => { this.clock.setTimeout(resolve, EXIT_FLUSH_GRACE_MS); });
          void Promise.race([this.save(), grace])
            .then(() => this.options.exit())
            .catch(error => this.options.log?.('exit-error', errorText(error)));
          return action;
        }
        case 'foreground-enter': this.resume(); return action;
        case 'foreground-exit':
        case 'exit': void this.save(); return action;
        default: return action; // long press and its release: no app action (the OS may use them)
      }
    } catch (error) {
      this.options.log?.('gesture-error', errorText(error));
    }
    this.drawSoon();
    return action;
  }

  /** The WebView came back (pageshow, resume, foreground): remount the page and draw now. */
  resume(): void {
    this.options.writer?.invalidate();
    this.draw();
  }

  /** Draw as soon as the writer's one-per-second limit allows. */
  drawSoon(): void {
    if (!this.running) return;
    this.draw();
  }

  /** One pending retry at most; a later one is not needed because each draw computes the current text. */
  private retryDraw(ms: number): void {
    if (this.soonHandle !== null) return;
    this.soonHandle = this.clock.setTimeout(() => { this.soonHandle = null; this.draw(); }, ms);
  }

  private save(): Promise<unknown> {
    return (this.options.flush?.() ?? Promise.resolve()).catch(error => this.options.log?.('flush-error', errorText(error)));
  }

  /**
   * Write the current panels. Port note: 0.2.1 drew only on ticks, so its writes were always a second
   * apart. Here a gesture also draws, between ticks; the next tick may then fall inside the writer's
   * one-per-second limit. Such a refused draw, or one blocked by a write still in flight, is retried as
   * soon as the writer allows, so the countdown never waits a whole extra second.
   */
  private draw(): void {
    const writer = this.options.writer;
    if (!writer || !this.running) return;
    const mono = this.clock.monotonic();
    const wait = writer.waitMs(mono);
    if (wait > 0 || writer.busy) { this.retryDraw(Math.max(wait, BUSY_RETRY_MS)); return; }
    let content: string;
    try { content = encodePanels(this.options.source.panels(this.clock.now())); }
    catch (error) { this.options.log?.('panels-error', errorText(error)); return; }
    void writer.tick(content, mono);
  }

  private tick(): void {
    this.ticks++;
    try { this.options.onTick?.(this.clock.now()); }
    catch (error) { this.options.log?.('tick-error', errorText(error)); }
    this.draw();
  }

  private scheduleNextTick(): void {
    const due = this.clock.monotonic() + TICK_MS;
    const check = (): void => {
      if (!this.running) return;
      const delay = due - this.clock.monotonic();
      if (delay > 0) { this.tickHandle = this.clock.setTimeout(check, Math.ceil(delay)); return; }
      this.tick();
      this.scheduleNextTick();
    };
    this.tickHandle = this.clock.setTimeout(check, TICK_MS);
  }
}
