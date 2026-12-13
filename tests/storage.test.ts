// Storage layer: the key-value write queue (src/storage/kv.ts) and the document store (src/storage/store.ts).
// Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeyValueStore, MAX_VALUE_CHARS, ValueTooLargeError, bridgeBackend, type Backend } from '../src/storage/kv.ts';
import {
  DeviceSettings, DeviceStore, LoadError, META_KEY, backupDocument, parseBackup, type Session,
} from '../src/storage/store.ts';

const PROGRAM = 'MONDAY - Full body\n- Goblet squat: 3x10 @ 16kg\n- Plank: 3x30s\n';

/** An in-memory stand-in for the Even app's storage. `writes` records every call in order. */
class MemoryBackend implements Backend {
  values = new Map<string, string>();
  writes: [string, string][] = [];
  refuse: (key: string) => boolean = () => false;
  /** While set, every write waits for this promise: the WebView is suspended mid-call. */
  hold: Promise<void> | null = null;
  inFlight = 0;
  maxInFlight = 0;
  async read(key: string): Promise<string | null> { return this.values.get(key) ?? null; }
  async write(key: string, value: string): Promise<void> {
    this.inFlight++;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      if (this.hold) await this.hold;
      if (this.refuse(key)) throw new Error('The Even app refused to save');
      this.writes.push([key, value]);
      if (value === '') this.values.delete(key); else this.values.set(key, value);
    } finally { this.inFlight--; }
  }
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>(r => { resolve = r; });
  return { promise, resolve };
}

const session = (date: string, dayId: string, reps = 10): Session => ({
  id: `${date}_${dayId}`, date, dayId, updatedAt: 1,
  exercises: { 'goblet-squat': { name: 'Goblet squat', unit: 'kg', sets: [
    { side: null, weight: 16, reps, seconds: null, done: true },
    { side: null, weight: 16, reps: null, seconds: null, done: false },
  ], pain: 2 } },
});

async function open(backend: MemoryBackend): Promise<DeviceStore> {
  const store = new DeviceStore(new KeyValueStore(backend), PROGRAM);
  await store.init();
  return store;
}

test('first run writes the starter program and an index, and reads back the same', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  assert.equal(store.firstRun, true);
  assert.equal(store.data.programText, PROGRAM);
  await store.flush();
  assert.ok(backend.values.has(META_KEY));
  const again = await open(backend);
  assert.equal(again.firstRun, false);
  assert.equal(again.data.programText, PROGRAM);
});

test('round trip: program, prefs, media and sessions in two months survive a restart', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.setProgramText(`${PROGRAM}\nWORKOUT - Extra\n- Push-up: 3x10\n`);
  await store.setPrefs({ unit: 'lb', rest: 120, viewUnit: 'kg', painLimit: 4 });
  await store.setMedia('goblet-squat', { video: 'https://www.youtube.com/watch?v=abcdefghijk' });
  await store.saveSession(session('2026-11-30', 'mon'));
  await store.saveSession(session('2026-12-03', 'thu', 8));
  await store.saveSession({ id: '2026-12-03_body', date: '2026-12-03', dayId: 'body', bodyWeight: 70.5, unit: 'kg', exercises: {}, updatedAt: 2 });
  await store.flush();
  const monthKeys = [...backend.values.keys()].filter(k => k.includes(':s:')).sort();
  assert.deepEqual(monthKeys, ['wg:1:s:2026-11', 'wg:1:s:2026-12'], 'one record per month');

  const again = await open(backend);
  assert.deepEqual(again.data, store.data);
  assert.equal(again.data.sessions['2026-12-03_thu'].exercises['goblet-squat'].sets[0].reps, 8);
  assert.equal(again.data.prefs?.unit, 'lb');
  assert.equal(again.data.prefs?.painLimit, 4);
});

test('a new month is indexed before its first record is written', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.flush();
  backend.writes = [];
  await store.saveSession(session('2027-01-04', 'mon'));
  await store.flush();
  assert.deepEqual(backend.writes.map(([key]) => key), [META_KEY, 'wg:1:s:2027-01']);
});

test('deleting a session and clearing a video are saved', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.saveSession(session('2026-12-01', 'tue'));
  await store.setMedia('plank', { video: 'https://youtu.be/abcdefghijk' });
  await store.deleteSession('2026-12-01_tue');
  await store.setMedia('plank', null);
  await store.flush();
  const again = await open(backend);
  assert.deepEqual(again.data.sessions, {});
  assert.deepEqual(again.data.media, {});
});

test('a value over the size limit is refused before anything changes', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.flush();
  const before = structuredClone(store.data);
  const huge = session('2026-12-01', 'tue');
  // 3000 exercises with 150-character names put the month's record over the 400,000-character limit.
  for (let i = 0; i < 3000; i++) huge.exercises[`ex-${i}`] = { name: `Exercise ${i}`.padEnd(150, '.'), sets: [] };
  await assert.rejects(store.saveSession(huge), ValueTooLargeError);
  assert.deepEqual(store.data, before, 'the in-memory session was rolled back');
  assert.throws(() => store.kv.set('wg:test', 'x'.repeat(MAX_VALUE_CHARS + 1)), ValueTooLargeError);
});

test('invalid backups are refused with every problem listed, and nothing is replaced', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.saveSession(session('2026-12-01', 'tue'));
  await store.flush();
  const snapshot = new Map(backend.values);
  const dataBefore = structuredClone(store.data);
  const good = JSON.parse(backupDocument(store.data, Date.UTC(2026, 11, 10), '1.1.0'));
  const cases: [string, string, RegExp][] = [
    ['empty', '', /empty/],
    ['not JSON', '{"programText": ', /not valid JSON/],
    ['another app', JSON.stringify({ ...good, app: 'other' }), /not a Workout Glass backup/],
    ['newer schema', JSON.stringify({ ...good, schema: 99 }), /newer version/],
    ['no sessions', JSON.stringify({ programText: PROGRAM }), /sessions: missing/],
    ['bad date', JSON.stringify({ ...good, sessions: { '2026-02-31_tue': { ...session('2026-02-31', 'tue') } } }), /real YYYY-MM-DD date/],
    ['bad set', JSON.stringify({ ...good, sessions: { '2026-12-01_tue': { ...good.sessions['2026-12-01_tue'],
      exercises: { 'goblet-squat': { name: 'Goblet squat', sets: [{ side: 'X', weight: -5, reps: 'ten', seconds: null, done: 'yes' }] } } } } }),
    /side must be L, R or empty/],
    ['mismatched id', JSON.stringify({ ...good, sessions: { '2026-12-02_tue': good.sessions['2026-12-01_tue'] } }), /id field does not match/],
    ['pain out of range', JSON.stringify({ ...good, sessions: { '2026-12-01_tue': { ...good.sessions['2026-12-01_tue'],
      exercises: { 'goblet-squat': { ...good.sessions['2026-12-01_tue'].exercises['goblet-squat'], pain: 11 } } } } }), /pain must be/],
  ];
  for (const [label, text, expected] of cases) {
    const result = parseBackup(text);
    assert.equal(result.ok, false, label);
    if (!result.ok) assert.match(result.problems.join('\n'), expected, label);
  }
  // A malformed set also reports its other problems, not just the first.
  const bad = parseBackup(cases[6][1]);
  assert.ok(!bad.ok && bad.problems.length >= 4, 'all problems of a set are listed');
  assert.deepEqual(store.data, dataBefore, 'parsing never touches the store');
  assert.deepEqual(backend.values, snapshot, 'nothing was written');
});

test("restore accepts this app's backup and the original app's file, skipping records this app does not use", async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.saveSession(session('2026-11-02', 'mon'));
  await store.flush();
  // The original app's "Download backup" shape: no app tag, records of features this app lacks, a photo.
  const original = {
    exportedAt: '2026-12-01T00:00:00.000Z', programText: PROGRAM, programUpdatedAt: 5,
    sessions: {
      '2026-12-01_tue': {
        ...session('2026-12-01', 'tue', 12),
        exercises: {
          ...session('2026-12-01', 'tue', 12).exercises,
          'measurement-aclRsi': { name: 'ACL-RSI', sets: [], measurement: { id: 'aclRsi', entry: {} } },
        },
      },
      '2026-12-01_test': { id: '2026-12-01_test', date: '2026-12-01', dayId: 'test', exercises: {}, test: {} },
      '2026-12-02_check': { id: '2026-12-02_check', date: '2026-12-02', dayId: 'check', exercises: {} },
      '2026-12-02_other-mon': { id: '2026-12-02_other-mon', date: '2026-12-02', dayId: 'other-mon', exercises: {} },
    },
    media: {
      'goblet-squat': { asset: 'photo-1', image: null, video: 'https://www.youtube.com/watch?v=abcdefghijk' },
      'test-slSquat': { video: 'https://www.youtube.com/watch?v=abcdefghijk' },
    },
    prefs: { unit: 'kg', rest: 60, viewUnit: null, painLimit: 3, bfr: false },
    phases: { active: 1 },
  };
  const result = parseBackup(JSON.stringify(original));
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.deepEqual(result.skipped, { sessions: 3, photos: 1, other: ['1 workout measurement', '1 test video link', 'training phases'] });
  assert.equal(parseBackup(JSON.stringify({ ...original, app: 'workout-glass' })).ok, false, 'tagged backups still validate their own formats');
  await store.replaceAll(result.data);
  await store.flush();
  const again = await open(backend);
  assert.deepEqual(Object.keys(again.data.sessions), ['2026-12-01_tue']);
  assert.deepEqual(Object.keys(again.data.sessions['2026-12-01_tue'].exercises), ['goblet-squat']);
  assert.equal(again.data.sessions['2026-12-01_tue'].exercises['goblet-squat'].sets[0].reps, 12);
  assert.deepEqual(again.data.media, { 'goblet-squat': { video: 'https://www.youtube.com/watch?v=abcdefghijk', updatedAt: 0 } });
  assert.equal(again.data.prefs?.rest, 60);
  assert.ok(![...backend.values.keys()].some(k => k.startsWith('wg:1:')), 'the old generation was cleared');

  // And this app's own backup round-trips.
  const own = parseBackup(backupDocument(again.data, Date.now(), '1.1.0'));
  assert.ok(own.ok);
  if (own.ok) assert.deepEqual(Object.keys(own.data.sessions), ['2026-12-01_tue']);
});

test('an interrupted restore leaves the old data in force', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.saveSession(session('2026-11-02', 'mon', 9));
  await store.flush();
  const restored = parseBackup(JSON.stringify({ programText: 'WORKOUT - Other\n- Push-up: 3x10\n', sessions: { '2026-12-01_tue': session('2026-12-01', 'tue') } }));
  assert.ok(restored.ok);
  if (!restored.ok) return;
  // The app is closed before the index switch reaches storage: the meta write is refused.
  backend.refuse = key => key === META_KEY;
  await store.replaceAll(restored.data);
  await assert.rejects(store.flush(), /refused/);
  const reopened = await open(backend);
  assert.deepEqual(Object.keys(reopened.data.sessions), ['2026-11-02_mon']);
  assert.equal(reopened.data.sessions['2026-11-02_mon'].exercises['goblet-squat'].sets[0].reps, 9);
  assert.equal(reopened.data.programText, PROGRAM);
});

test('corrupt saved data stops the load and is never overwritten', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.saveSession(session('2026-12-01', 'tue'));
  await store.flush();
  backend.values.set('wg:1:s:2026-12', '{"2026-12-01_tue": {"id": "2026-12-01_tue", ');
  const before = new Map(backend.values);
  backend.writes = [];
  await assert.rejects(open(backend), LoadError);
  assert.deepEqual(backend.writes, []);
  assert.deepEqual(backend.values, before);
  backend.values.set(META_KEY, JSON.stringify({ app: 'workout-glass', schema: 7, generation: 1, months: [], updatedAt: 0 }));
  await assert.rejects(open(backend), /newer version/);
});

test('a write while the WebView is suspended: one call in flight, newer values wait, nothing is lost', async () => {
  const backend = new MemoryBackend();
  const kv = new KeyValueStore(backend);
  const suspended = deferred();
  backend.hold = suspended.promise;
  kv.set('wg:a', '1');               // in flight, held by the suspension
  kv.set('wg:a', '2');               // replaced before it is written
  kv.set('wg:b', 'x');
  kv.set('wg:a', '3');               // latest a, now after b in the queue
  assert.equal(kv.get('wg:a'), '3', 'reads see the newest value at once');
  assert.equal(kv.busy, true);
  let flushed = false;
  const flush = kv.flush().then(() => { flushed = true; });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(flushed, false, 'flush waits while suspended');
  assert.equal(backend.writes.length, 0);
  backend.hold = null;
  suspended.resolve();
  await flush;
  assert.deepEqual(backend.writes, [['wg:a', '1'], ['wg:b', 'x'], ['wg:a', '3']]);
  assert.equal(backend.values.get('wg:a'), '3');
  assert.equal(backend.maxInFlight, 1, 'never two bridge calls at once');
  assert.equal(kv.busy, false);
});

test('a session saved while suspended reaches storage after resume', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.flush();
  const suspended = deferred();
  backend.hold = suspended.promise;
  const s = session('2026-12-01', 'tue');
  await store.saveSession(s);
  s.exercises['goblet-squat'].sets[1].done = true;
  s.updatedAt = 3;
  await store.saveSession(s);
  assert.equal(store.pending(), true);
  backend.hold = null;
  suspended.resolve();
  await store.flush();
  const again = await open(backend);
  assert.equal(again.data.sessions['2026-12-01_tue'].exercises['goblet-squat'].sets[1].done, true);
});

test('a refused write is reported, kept and retried; recovery is reported too', async () => {
  const backend = new MemoryBackend();
  const kv = new KeyValueStore(backend);
  const errors: (string | null)[] = [];
  kv.onError = error => { errors.push(error ? error.message : null); };
  let refusals = 2;
  backend.refuse = () => refusals-- > 0;
  kv.set('wg:a', 'first');
  await assert.rejects(kv.flush(), /refused/);
  assert.deepEqual(errors, ['The Even app refused to save']);
  assert.equal(kv.status.failed, true);
  kv.set('wg:b', 'second');          // queued behind the failed value, not lost
  kv.retry();                        // the app's 1-second tick calls this
  await assert.rejects(kv.flush(), /refused/);
  kv.retry();
  await kv.flush();
  assert.equal(backend.values.get('wg:a'), 'first');
  assert.equal(backend.values.get('wg:b'), 'second');
  assert.deepEqual(errors, ['The Even app refused to save', 'The Even app refused to save', null]);
});

test('a value set during a refused call replaces it instead of being overwritten by the retry', async () => {
  const backend = new MemoryBackend();
  const kv = new KeyValueStore(backend);
  const gate = deferred();
  backend.hold = gate.promise;
  backend.refuse = () => true;
  kv.set('wg:a', 'old');
  kv.set('wg:a', 'new');             // queued while "old" is in flight
  backend.hold = null;
  gate.resolve();
  await assert.rejects(kv.flush());
  backend.refuse = () => false;
  kv.retry();
  await kv.flush();
  assert.equal(backend.values.get('wg:a'), 'new');
  assert.deepEqual(backend.writes, [['wg:a', 'new']]);
});

test('Even bridge backend: empty string is absent, false is a refusal', async () => {
  const stored = new Map<string, string>();
  let accept = true;
  const backend = bridgeBackend({
    async getLocalStorage(key) { return stored.get(key) ?? ''; },
    async setLocalStorage(key, value) { if (accept) stored.set(key, value); return accept; },
  });
  assert.equal(await backend.read('missing'), null);
  await backend.write('k', 'v');
  assert.equal(await backend.read('k'), 'v');
  accept = false;
  await assert.rejects(backend.write('k', 'w'), /refused/);
});

test('per-device settings persist in one record', async () => {
  const backend = new MemoryBackend();
  const kv = new KeyValueStore(backend);
  const settings = new DeviceSettings(kv);
  settings.set('appearance', { mode: 'dark', style: 'mono' });
  settings.set('planDrafts', { '2026-12-01_tue': 'Push-up: 3x10' });
  settings.set('planDrafts', null);
  await kv.flush();
  const kv2 = new KeyValueStore(backend);
  await kv2.load(['wg:device']);
  const again = new DeviceSettings(kv2);
  assert.deepEqual(again.get('appearance'), { mode: 'dark', style: 'mono' });
  assert.equal(again.get('planDrafts'), null);
});

// 'Delete all data' (Settings): every key removed, the index last, nothing written after, and the next start is a
// first run with the starter program.
test('eraseAll removes every record, the settings and the glasses state; the next start is a first run', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.setProgramText(`${PROGRAM}\nWORKOUT - Extra\n- Push-up: 3x10\n`);
  await store.saveSession(session('2026-11-02', 'mon'));
  await store.saveSession(session('2026-12-07', 'mon'));
  await store.setPrefs({ unit: 'lb', rest: 60, painLimit: 4 });
  await store.setMedia('goblet-squat', { video: 'https://youtu.be/abcdefghijk' });
  new DeviceSettings(store.kv).set('appearance', { mode: 'dark', style: 'mono' });
  store.kv.setJSON('wg:glass', { selection: { exerciseId: 'goblet-squat' } });
  await store.flush();
  assert.ok(backend.values.size >= 8, `seeded ${backend.values.size} keys`);

  backend.writes = [];
  await store.eraseAll();
  assert.equal(backend.values.size, 0, `left behind: ${[...backend.values.keys()].join(', ')}`);
  assert.deepEqual(backend.writes.at(-1), [META_KEY, ''], 'the index is removed last');
  assert.ok(backend.writes.every(([, value]) => value === ''), 'an erase only removes');

  // A late save (the glasses state on the next tick, a timer) cannot recreate a key before the restart.
  store.kv.setJSON('wg:glass', { selection: null });
  await store.saveSession(session('2026-12-08', 'tue'));
  await store.flush();
  assert.equal(backend.values.size, 0, 'nothing is written after the erase');
  assert.equal(store.kv.isSealed, true);

  const again = await open(backend);
  assert.equal(again.firstRun, true);
  assert.equal(again.data.programText, PROGRAM);
  assert.deepEqual(again.data.sessions, {});
  assert.deepEqual(again.data.media, {});
  assert.equal(again.data.prefs, null);
  await again.kv.load(['wg:device']);
  assert.equal(new DeviceSettings(again.kv).get('appearance'), null);
});

test('an interrupted erase (the index removal refused) reads back as the starter program and no history', async () => {
  const backend = new MemoryBackend();
  const store = await open(backend);
  await store.setProgramText(`${PROGRAM}\nWORKOUT - Extra\n- Push-up: 3x10\n`);
  await store.saveSession(session('2026-12-07', 'mon'));
  await store.flush();
  backend.refuse = key => key === META_KEY;
  await assert.rejects(store.eraseAll(1, 1));
  assert.ok(backend.values.has(META_KEY), 'the index is still there');
  const again = await open(backend);
  assert.equal(again.firstRun, false);
  assert.equal(again.data.programText, PROGRAM, 'its program record is gone: the starter program');
  assert.deepEqual(again.data.sessions, {}, 'its months are gone: no history');
});

test('the delete confirmation needs the exact words, ignoring case and extra spaces', async () => {
  const { ERASE_PHRASE, eraseConfirmed } = await import('../src/phone/util.js');
  assert.equal(ERASE_PHRASE, 'DELETE ALL');
  for (const typed of ['DELETE ALL', 'delete all', '  Delete   All ', 'DELETE ALL']) assert.equal(eraseConfirmed(typed), true, typed);
  for (const typed of ['', 'DELETE', 'DELETEALL', 'DELETE ALL!', 'delete everything', 'ALL DELETE', null, undefined]) {
    assert.equal(eraseConfirmed(typed), false, String(typed));
  }
});
