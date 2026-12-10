// The glasses display writer, from Workout Glass 0.2.1: one native transaction at a time, at most one
// attempt per second, and no queue of stale frames (the caller passes the current text on every tick).
// Pattern adapted from Orca Glass (MIT, 2ero20ne); see THIRD-PARTY-NOTICES.md.
export interface NativeTransport {
  mount(content: string): Promise<void>;
  update(content: string): Promise<void>;
}

export const MIN_INTERVAL_MS = 1000;

export class NativeWriter {
  private mounted = false;
  private busy_ = false;
  private epoch = 0;
  private lastAttempt = -Infinity;
  private lastContent: string | null = null;
  private readonly transport: NativeTransport;
  private readonly acknowledged: () => void;
  private readonly failed: (error: unknown) => void;

  constructor(transport: NativeTransport, acknowledged: () => void, failed: (error: unknown) => void) {
    this.transport = transport;
    this.acknowledged = acknowledged;
    this.failed = failed;
  }

  /** True while a native call is in flight. */
  get busy(): boolean { return this.busy_; }

  /** Forget the mounted page (reconnect, resume): the next tick remounts. */
  invalidate(): void { this.mounted = false; this.epoch++; }

  /** Milliseconds until a tick may write again (0 when it may write now). */
  waitMs(monotonicMs: number): number {
    return Math.max(0, MIN_INTERVAL_MS - (monotonicMs - this.lastAttempt));
  }

  async tick(content: string, monotonicMs: number): Promise<boolean> {
    if (this.busy_ || monotonicMs - this.lastAttempt < MIN_INTERVAL_MS) return false;
    if (this.mounted && content === this.lastContent) return false;
    this.busy_ = true;
    this.lastAttempt = monotonicMs;
    const epoch = this.epoch;
    try {
      if (this.mounted) await this.transport.update(content);
      else await this.transport.mount(content);
      if (epoch === this.epoch) { this.mounted = true; this.lastContent = content; }
      this.acknowledged();
      return true;
    } catch (error) {
      this.mounted = false;
      this.failed(error);
      return false;
    } finally { this.busy_ = false; }
  }
}
