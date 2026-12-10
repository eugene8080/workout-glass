// Serialised writers for the glasses display and for storage. Adapted from Workout Glass 0.2.x, whose
// display pattern (one native transaction at a time, latest frame only, remount after any rejection) is
// in turn adapted from Orca Glass (MIT, 2ero20ne); see THIRD-PARTY-NOTICES.md.
import type { Frame } from './screens.ts';

export interface NativeTransport {
  /** Create (first time) or rebuild the whole page, then upload its image if it has one. */
  mount(frame: Frame): Promise<void>;
  /** Flicker-free text update of one container. */
  updateText(frame: Frame, index: number): Promise<void>;
  updateImage(frame: Frame): Promise<void>;
}

interface Mounted {
  kind: Frame['page']['kind'];
  texts: string[];
  imageKey: string | null;
}

/**
 * Display writer. `request` stores only the latest frame; a slow Bluetooth write can never build a
 * backlog of stale countdowns. When the page kind is unchanged it sends only the containers whose text
 * changed, plus the image when its key changed. Any rejection forgets the mounted page, so the next
 * request (the once-a-second tick at the latest) remounts the whole page.
 */
export class NativeWriter {
  private mounted: Mounted | null = null;
  private pending: Frame | null = null;
  private busy = false;
  private epoch = 0;
  private readonly transport: NativeTransport;
  private readonly acknowledged: (frame: Frame) => void;
  private readonly failed: (error: unknown, frame: Frame) => void;

  constructor(transport: NativeTransport, acknowledged: (frame: Frame) => void, failed: (error: unknown, frame: Frame) => void) {
    this.transport = transport;
    this.acknowledged = acknowledged;
    this.failed = failed;
  }

  /** Forget the mounted page (reconnect, resume, rejected write): the next frame is a full mount. */
  invalidate(): void {
    this.mounted = null;
    this.epoch++;
  }

  get idle(): boolean {
    return !this.busy && this.pending === null;
  }

  request(frame: Frame): void {
    this.pending = frame;
    if (!this.busy) void this.drain();
  }

  /** Resolves when no write is in flight or queued (tests and the simulator script use it). */
  async settle(): Promise<void> {
    while (!this.idle) await new Promise(resolve => setTimeout(resolve, 5));
  }

  private async drain(): Promise<void> {
    this.busy = true;
    try {
      while (this.pending) {
        const frame = this.pending;
        this.pending = null;
        if (this.isShowing(frame)) continue;
        const epoch = this.epoch;
        try {
          await this.write(frame);
          // An invalidate during the write means the glasses may not show it any more.
          if (epoch === this.epoch) {
            this.mounted = { kind: frame.page.kind, texts: [...frame.texts], imageKey: frame.image?.key ?? null };
          }
          this.acknowledged(frame);
        } catch (error) {
          // Only request() refills `pending`, so a failing link cannot make this loop spin; the next
          // request (a gesture, or the once-a-second tick) retries with a full mount.
          this.mounted = null;
          this.failed(error, frame);
        }
      }
    } finally {
      this.busy = false;
    }
  }

  private isShowing(frame: Frame): boolean {
    const m = this.mounted;
    return !!m && m.kind === frame.page.kind && (frame.image?.key ?? null) === m.imageKey &&
      m.texts.length === frame.texts.length && m.texts.every((t, i) => t === frame.texts[i]);
  }

  private async write(frame: Frame): Promise<void> {
    const m = this.mounted;
    if (!m || m.kind !== frame.page.kind) {
      this.mounted = null;
      await this.transport.mount(frame);
      return;
    }
    // Same layout: record each acknowledged container so a later failure resends only what is stale.
    for (let i = 0; i < frame.texts.length; i++) {
      if (m.texts[i] === frame.texts[i]) continue;
      await this.transport.updateText(frame, i);
      m.texts[i] = frame.texts[i];
    }
    if (frame.image && frame.image.key !== m.imageKey) {
      await this.transport.updateImage(frame);
      m.imageKey = frame.image.key;
    }
  }
}

type Snapshot = { generation: number; raw: string };
type Barrier = { resolve: () => void; reject: (error: unknown) => void };

/**
 * Storage writer, unchanged in behaviour from 0.2.x: one write in flight, one latest pending snapshot,
 * and explicit barriers (`save`) that resolve when their own or a newer snapshot is acknowledged.
 */
export class StateWriter {
  private pending: Snapshot | null = null;
  private running = false;
  private submitted = 0;
  private acknowledged = 0;
  private failedGeneration = 0;
  private lastError: unknown;
  private barriers = new Map<number, Barrier[]>();
  private readonly write: (raw: string) => Promise<void>;
  private readonly settled: (error: unknown | null) => void;

  constructor(write: (raw: string) => Promise<void>, settled: (error: unknown | null) => void = () => {}) {
    this.write = write;
    this.settled = settled;
  }

  get status(): { pending: number; inFlight: number; waiters: number; acknowledged: number } {
    return { pending: Number(this.pending !== null), inFlight: Number(this.running),
      waiters: [...this.barriers.values()].reduce((count, entries) => count + entries.length, 0), acknowledged: this.acknowledged };
  }

  enqueue(raw: string): number {
    const generation = ++this.submitted;
    this.pending = { generation, raw };
    if (!this.running) { this.running = true; void this.drain(); }
    return generation;
  }

  save(raw: string): Promise<void> { return this.whenPersisted(this.enqueue(raw)); }

  /** Resolves once the latest submitted snapshot is acknowledged, or rejects with its failure. */
  flush(): Promise<void> {
    return this.submitted ? this.whenPersisted(this.submitted) : Promise.resolve();
  }

  whenPersisted(generation: number): Promise<void> {
    if (!Number.isSafeInteger(generation) || generation < 1 || generation > this.submitted) {
      return Promise.reject(new Error('Unknown persistence generation'));
    }
    if (generation <= this.acknowledged) return Promise.resolve();
    if (generation <= this.failedGeneration) return Promise.reject(this.lastError);
    return new Promise((resolve, reject) => {
      const entries = this.barriers.get(generation) ?? [];
      entries.push({ resolve, reject });
      this.barriers.set(generation, entries);
    });
  }

  private async drain(): Promise<void> {
    while (this.pending !== null) {
      const snapshot = this.pending;
      this.pending = null;
      let failure: unknown | null = null;
      try {
        await this.write(snapshot.raw);
        this.acknowledged = snapshot.generation;
      } catch (error) {
        failure = error instanceof Error ? error : new Error(String(error));
        this.failedGeneration = snapshot.generation;
        this.lastError = failure;
      }
      // A later queued generation cannot hold an already acknowledged barrier.
      for (const [generation, entries] of this.barriers) {
        if (generation > snapshot.generation) continue;
        this.barriers.delete(generation);
        for (const entry of entries) {
          if (failure === null) entry.resolve();
          else entry.reject(failure);
        }
      }
      this.settled(failure);
    }
    this.running = false;
  }
}
