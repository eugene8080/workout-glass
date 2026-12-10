import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App, type Platform } from '../src/app.ts';
import { emptyData, validateData } from '../src/model.ts';
import { DATA_KEY, decodeData, encodeData, exportDocument, migrate, parseImport, type Migration } from '../src/storage.ts';
import { firstRunData, STARTERS, copyStarter, kgToRoundLb } from '../src/starters.ts';
import { MONDAY_9AM, sampleData, session } from './fixtures.ts';

function memoryPlatform(initial: Record<string, string> = {}): Platform & { store: Map<string, string>; writes: string[] } {
  const store = new Map(Object.entries(initial));
  const writes: string[] = [];
  return {
    store, writes,
    async read(key) { return store.get(key) ?? null; },
    async write(key, value) { writes.push(key); store.set(key, value); },
    async exit() {},
    render() {},
  };
}

test('backup export imports back to identical data', () => {
  const data = { ...sampleData(), history: [session('wk-a1', MONDAY_9AM)] };
  const result = parseImport(exportDocument(data, MONDAY_9AM, '1.0.0'));
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.data, data);
  // A bare data document (no wrapper) is accepted too.
  const bare = parseImport(encodeData(data));
  assert.equal(bare.ok, true);
});

test('invalid imports are refused with reasons and leave current data and storage untouched', async () => {
  const platform = memoryPlatform({ [DATA_KEY]: encodeData(sampleData()) });
  const app = new App(platform);
  await app.load(MONDAY_9AM);
  const before = JSON.stringify(app.data);
  const storedBefore = platform.store.get(DATA_KEY);
  const writesBefore = platform.writes.length;

  const broken = JSON.parse(exportDocument(sampleData(), MONDAY_9AM, '1.0.0'));
  broken.data.routines[0].exercises[0].sets = 0;          // out of range
  broken.data.routines[0].exercises[1].unit = 'stone';    // unknown unit
  broken.data.plan[3] = 'rt-missing';                     // unknown routine
  const cases: [string, RegExp][] = [
    [JSON.stringify(broken), /sets: must be a whole number from 1 to 20/],
    ['{"app":"other-app","data":{}}', /not a Workout Glass backup/],
    ['{ not json', /not valid JSON/],
    ['', /empty/],
    [JSON.stringify({ ...JSON.parse(encodeData(sampleData())), schema: 99 }), /newer version/],
    [JSON.stringify({ app: 'workout-glass', schema: 1, data: { ...JSON.parse(encodeData(sampleData())), schema: 2 } }), /disagree/],
  ];
  for (const [text, reason] of cases) {
    const result = parseImport(text);
    assert.equal(result.ok, false, text.slice(0, 40));
    if (!result.ok) assert.ok(result.problems.some(p => reason.test(p)), `${reason} in ${result.problems.join(' | ')}`);
  }
  const all = parseImport(JSON.stringify(broken));
  if (!all.ok) assert.ok(all.problems.length >= 3, 'every problem is reported, not only the first');

  // The page only calls replaceData after ok === true, so nothing changed.
  assert.equal(JSON.stringify(app.data), before);
  assert.equal(platform.store.get(DATA_KEY), storedBefore);
  assert.equal(platform.writes.length, writesBefore);
});

test('a valid import replaces data, but not while a workout is running', async () => {
  const platform = memoryPlatform();
  const app = new App(platform);
  await app.load(MONDAY_9AM);
  const incoming = { ...sampleData(), history: [session('wk-b1', MONDAY_9AM - 86_400_000)] };
  app.start(app.data.routines[0], MONDAY_9AM);
  assert.throws(() => app.replaceData(incoming, MONDAY_9AM), /End the current workout/);
  app.end(MONDAY_9AM + 1000);
  app.replaceData(incoming, MONDAY_9AM + 2000);
  await app.flush();
  assert.deepEqual(decodeData(platform.store.get(DATA_KEY)), { kind: 'ok', data: incoming, migrated: false });
});

test('unreadable stored data is kept, never overwritten, until the user acts', async () => {
  const platform = memoryPlatform({ [DATA_KEY]: '{"schema":1,"routines":"oops"}' });
  const app = new App(platform);
  await app.load(MONDAY_9AM);
  assert.ok(app.loadProblems.length > 0);
  assert.equal(app.unreadableData, '{"schema":1,"routines":"oops"}');
  assert.equal(app.view.kind, 'message');
  assert.throws(() => app.setData(emptyData()), /unreadable/);
  await app.flush();
  assert.equal(platform.store.get(DATA_KEY), '{"schema":1,"routines":"oops"}');
  app.startOver(MONDAY_9AM);
  await app.flush();
  assert.equal(decodeData(platform.store.get(DATA_KEY)).kind, 'ok');
});

test('first run seeds two starter copies and a Mon/Wed/Fri plan', async () => {
  const platform = memoryPlatform();
  const app = new App(platform);
  await app.load(MONDAY_9AM);
  assert.deepEqual(app.data.routines.map(r => r.name), ['Full body A', 'Full body B']);
  assert.equal(app.data.plan.filter(Boolean).length, 3);
  assert.deepEqual(validateData(app.data).problems, []);
  await app.flush();
  assert.ok(platform.store.has(DATA_KEY));
});

test('starters are valid in both units and copies get fresh ids', () => {
  for (const starter of STARTERS) {
    for (const unit of ['kg', 'lb'] as const) {
      const a = copyStarter(starter, unit);
      const b = copyStarter(starter, unit);
      assert.notEqual(a.id, b.id);
      assert.deepEqual(validateData({ ...emptyData(), routines: [a] }).problems, []);
      assert.ok(a.exercises.every(e => e.unit === unit));
    }
  }
  assert.equal(kgToRoundLb(16), 35);
  assert.deepEqual(validateData(firstRunData(emptyData())).problems, []);
});

test('migration runner upgrades step by step and refuses gaps and newer schemas', () => {
  const steps: Record<number, Migration> = {
    1: doc => ({ ...doc, schema: 2, added: true }),
    2: doc => ({ ...doc, schema: 3, renamed: doc.added }),
  };
  const upgraded = migrate({ schema: 1, keep: 'x' }, steps, 3);
  assert.deepEqual(upgraded, { doc: { schema: 3, keep: 'x', added: true, renamed: true }, migrated: true, problems: [] });
  assert.equal(migrate({ schema: 1 }, { 1: steps[1] }, 3).doc, null, 'a missing step is an error');
  assert.match(migrate({ schema: 4 }, steps, 3).problems[0], /newer version/);
  assert.equal(migrate({ schema: 'one' }, steps, 3).doc, null);
  assert.deepEqual(migrate({ schema: 1 }).problems, [], 'current schema 1 needs no migration');
});

test('validation rejects duplicate ids, bad weights and empty names', () => {
  const data = sampleData();
  const routine = data.routines[0];
  const bad = { ...data, routines: [routine, { ...routine, name: '  ', exercises: [{ ...routine.exercises[0], weight: 10.1 }] }] };
  const { problems } = validateData(JSON.parse(JSON.stringify(bad)));
  assert.ok(problems.some(p => /duplicate id/.test(p)));
  assert.ok(problems.some(p => /steps of 0.25/.test(p)));
  assert.ok(problems.some(p => /must not be empty/.test(p)));
});
