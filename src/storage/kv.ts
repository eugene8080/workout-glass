// Key-value storage with an in-memory cache and one serialised write queue.
//
// On the phone the backend is the Even SDK's bridge.setLocalStorage / getLocalStorage (one store per
// package, cleared on uninstall). In the browser preview it is window.localStorage. Reads happen once, at
// boot, into the cache; after that every read is synchronous, so the ported phone code (which read
// localStorage synchronously) keeps its shape.
//
// Writes:
// - Each set() replaces any unwritten value for that key (latest wins) and moves the key to the end of the
//   queue, so the queue order is the order of the last set() calls. The document store relies on this:
//   it writes an index before a new document, and a restore's commit record after all its documents.
// - One bridge call is in flight at a time. If the WebView is suspended (phone locked) mid-call, the call
//   simply resumes later; newer values wait in the queue and nothing is reordered or lost.
// - A refused write stays queued and is retried by retry() (the app calls it on its 1-second tick), so a
//   transient failure does not drop data. The error is reported once per failure through onError.

export interface Backend {
  read(key: string): Promise<string | null>;
  /** Must throw (or reject) when the platform refuses the value. */
  write(key: string, value: string): Promise<void>;
}

/**
 * Largest value the app writes under one key. The Even SDK 0.0.16 typings and the public docs give no
 * per-value limit, so the app keeps every value well below what a phone key-value store holds and splits
 * workout history by month. A value above this is refused before it reaches the bridge.
 */
export const MAX_VALUE_CHARS = 400_000;

export class ValueTooLargeError extends Error {
  constructor(key: string, size: number) {
    super(`The value for ${key} is ${size} characters; the limit is ${MAX_VALUE_CHARS}`);
    this.name = 'ValueTooLargeError';
  }
}

type Waiter = { resolve: () => void; reject: (error: Error) => void };

export class KeyValueStore {
  private readonly cache = new Map<string, string>();
  private readonly queue = new Map<string, string>();
  private inFlight: string | null = null;
  private running = false;
  private waiters: Waiter[] = [];
  private failed = false;
  private sealed = false;
  /** The last write error, cleared by the next successful write. */
  lastError: Error | null = null;
  /** Called once per failed write and once when writing recovers (with null). */
  onError: (error: Error | null) => void = () => {};
  private readonly backend: Backend;

  constructor(backend: Backend) {
    this.backend = backend;
  }

  /** Read keys into the cache. A missing key, or an empty string, is absent. Reads run one at a time. */
  async load(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      if (this.cache.has(key) || this.queue.has(key)) continue;
      const value = await this.backend.read(key);
      if (value !== null && value !== '') this.cache.set(key, value);
    }
  }

  get(key: string): string | null {
    return this.cache.get(key) ?? null;
  }

  /** Parse a JSON value from the cache. Throws on corrupt JSON so the caller never overwrites it silently. */
  getJSON<T>(key: string): T | null {
    const raw = this.get(key);
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  }

  /** Throws ValueTooLargeError before changing anything when the value is over the limit. */
  set(key: string, value: string): void {
    if (typeof value !== 'string') throw new TypeError('KeyValueStore values must be strings');
    // After seal() nothing new is queued: see seal().
    if (this.sealed) return;
    if (value.length > MAX_VALUE_CHARS) throw new ValueTooLargeError(key, value.length);
    if (value === '') this.cache.delete(key); else this.cache.set(key, value);
    // delete + set moves the key to the end of the Map's insertion order.
    this.queue.delete(key);
    this.queue.set(key, value);
    this.kick();
  }

  setJSON(key: string, value: unknown): void {
    this.set(key, JSON.stringify(value));
  }

  /** An empty string is how the Even SDK clears a key. */
  remove(key: string): void {
    this.set(key, '');
  }

  /**
   * Accept no more writes; values queued before this are still written. 'Delete all data' seals the store
   * after queuing its removals, so a late save (the glasses state, a timer) cannot recreate a removed key
   * before the app restarts. There is no unseal: the app reloads right after.
   */
  seal(): void {
    this.sealed = true;
  }

  get isSealed(): boolean {
    return this.sealed;
  }

  /** True while any write is queued or in flight. */
  get busy(): boolean {
    return this.running || this.queue.size > 0;
  }

  get status(): { queued: number; inFlight: string | null; failed: boolean } {
    return { queued: this.queue.size, inFlight: this.inFlight, failed: this.failed };
  }

  /** Resume after a failure. Safe to call on every tick: it does nothing while healthy or busy. */
  retry(): void {
    if (this.failed && !this.running && this.queue.size) {
      this.failed = false;
      this.kick();
    }
  }

  /** Resolves when every value set so far is written; rejects if a write fails first. */
  flush(): Promise<void> {
    if (!this.busy) return this.failed && this.lastError ? Promise.reject(this.lastError) : Promise.resolve();
    if (this.failed) this.retry();
    return new Promise((resolve, reject) => { this.waiters.push({ resolve, reject }); });
  }

  private kick(): void {
    if (this.running || this.failed) return;
    this.running = true;
    void this.drain();
  }

  private settleWaiters(error: Error | null): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const waiter of waiters) {
      if (error) waiter.reject(error); else waiter.resolve();
    }
  }

  private async drain(): Promise<void> {
    while (this.queue.size) {
      const [key, value] = this.queue.entries().next().value as [string, string];
      this.queue.delete(key);
      this.inFlight = key;
      try {
        await this.backend.write(key, value);
        if (this.lastError) { this.lastError = null; this.onError(null); }
      } catch (caught) {
        const error = caught instanceof Error ? caught : new Error(String(caught));
        // Put the value back unless a newer one was queued while this call was in flight.
        if (!this.queue.has(key)) {
          const rest = [...this.queue.entries()];
          this.queue.clear();
          this.queue.set(key, value);
          for (const [k, v] of rest) this.queue.set(k, v);
        }
        this.inFlight = null;
        this.running = false;
        this.failed = true;
        this.lastError = error;
        this.onError(error);
        this.settleWaiters(error);
        return;
      }
      this.inFlight = null;
    }
    this.running = false;
    this.settleWaiters(null);
  }
}

/** Browser preview backend: this browser's localStorage. */
export function browserBackend(storage: Storage): Backend {
  return {
    async read(key) { return storage.getItem(key); },
    async write(key, value) {
      if (value === '') storage.removeItem(key); else storage.setItem(key, value);
    },
  };
}

/** Minimal shape of the Even SDK bridge used for storage, so this module needs no SDK import. */
export interface StorageBridge {
  getLocalStorage(key: string): Promise<string>;
  setLocalStorage(key: string, value: string): Promise<boolean>;
}

/** Even SDK backend. setLocalStorage resolves false when the host refuses; that becomes an error. */
export function bridgeBackend(bridge: StorageBridge): Backend {
  return {
    async read(key) {
      const value = await bridge.getLocalStorage(key);
      return typeof value === 'string' && value !== '' ? value : null;
    },
    async write(key, value) {
      if (!await bridge.setLocalStorage(key, value)) throw new Error('The Even app refused to save');
    },
  };
}
