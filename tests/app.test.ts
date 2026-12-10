// The glasses flow through the controller with a fake platform: gestures in, frames and storage out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App, type Platform } from '../src/app.ts';
import type { Frame } from '../src/screens.ts';
import { ACTIVE_KEY, DATA_KEY, encodeData } from '../src/storage.ts';
import { MONDAY_9AM, sampleData } from './fixtures.ts';

function fakePlatform(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const frames: Frame[] = [];
  let exits = 0;
  const platform: Platform = {
    async read(key) { return store.get(key) ?? null; },
    async write(key, value) { store.set(key, value); },
    async exit() { exits++; },
    render(frame) { frames.push(frame); },
  };
  return { platform, store, frames, exits: () => exits, body: () => frames.at(-1)!.texts[2], head: () => frames.at(-1)!.texts[0] };
}

test('glasses journey: home, start, set done, rest, skip, next exercise, finish, home', async () => {
  const f = fakePlatform({ [DATA_KEY]: encodeData(sampleData()) });
  const app = new App(f.platform);
  let t = MONDAY_9AM;
  await app.load(t);
  assert.match(f.body(), /^Today: Test day/);
  assert.match(f.body(), /3 exercises · about \d+ min/);

  app.handle('press', t += 1000);
  assert.equal(app.view.kind, 'workout');
  assert.match(f.body(), /Goblet squat\n10 × 16 kg\nLast: none yet/);
  assert.equal(f.head(), 'Set 1/2');

  app.handle('press', t += 30_000);
  assert.equal(app.active!.phase, 'rest');
  assert.equal(f.frames.at(-1)!.page.kind, 'rest');
  assert.equal(f.frames.at(-1)!.image!.key, 'rest:1:00');
  app.tick(t + 15_000);
  assert.equal(f.frames.at(-1)!.image!.key, 'rest:0:45');

  app.handle('press', t += 20_000);   // skip rest
  assert.equal(f.head(), 'GO · Set 2/2');
  app.handle('down', t += 1000);      // next exercise
  assert.match(f.body(), /^One-arm row\nL 8 × 12 kg/);
  app.handle('up', t += 1000);        // back to the squat
  app.handle('press', t += 30_000);   // squat set 2 -> rest towards the row
  app.tick(app.active!.rest!.deadline);
  assert.equal(f.head(), 'GO · Set 1/1');
  app.handle('press', t = app.active!.lastActivityAt + 20_000);  // L
  assert.equal(f.head(), 'Switch side · Set 1/1');
  app.handle('press', t += 20_000);   // R -> rest
  app.handle('press', t += 5_000);    // skip
  app.handle('press', t += 30_000);   // plank, last set -> finish
  assert.equal(app.view.kind, 'finish');
  assert.equal(app.active, null);
  assert.equal(f.head(), 'WORKOUT DONE');
  assert.match(f.body(), /5 sets/);
  assert.match(f.body(), /This week: 1 of 3/);
  await app.flush();
  assert.equal(f.store.get(ACTIVE_KEY), '');
  assert.equal(JSON.parse(f.store.get(DATA_KEY)!).history.length, 1);

  app.handle('press', t += 1000);
  assert.equal(app.view.kind, 'home');
  // The next start of the same routine shows last time's values.
  app.handle('press', t += 1000);
  assert.match(f.body(), /Last: 10 × 16 kg/);
});

test('root double press calls the system exit; workout double press opens the menu', async () => {
  const f = fakePlatform({ [DATA_KEY]: encodeData(sampleData()) });
  const app = new App(f.platform);
  await app.load(MONDAY_9AM);
  app.handle('double', MONDAY_9AM + 1000);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(f.exits(), 1, 'home is the root page: shutDownPageContainer(1)');

  app.handle('press', MONDAY_9AM + 2000);
  app.handle('double', MONDAY_9AM + 3000);
  assert.equal(app.view.kind, 'menu');
  assert.match(f.body(), /^> Resume\n {3}End workout\n {3}Close app/);
  app.handle('double', MONDAY_9AM + 4000);
  assert.equal(app.view.kind, 'workout', 'double press backs out of the menu');
  app.handle('double', MONDAY_9AM + 5000);
  app.handle('down', MONDAY_9AM + 6000);
  app.handle('press', MONDAY_9AM + 7000);   // End workout with nothing logged -> home
  assert.equal(app.view.kind, 'home');
  assert.equal(app.active, null);
  assert.equal(app.data.history.length, 0);
  // Close app from the menu keeps the workout and asks the system to exit.
  app.handle('press', MONDAY_9AM + 8000);
  app.handle('double', MONDAY_9AM + 9000);
  app.handle('up', MONDAY_9AM + 10_000);    // wraps to Close app
  app.handle('press', MONDAY_9AM + 11_000);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(f.exits(), 2);
  assert.ok(app.active, 'workout kept for the next launch');
});

test('relaunch mid-rest resumes the workout; a rest that ended meanwhile shows GO', async () => {
  const f = fakePlatform({ [DATA_KEY]: encodeData(sampleData()) });
  const first = new App(f.platform);
  await first.load(MONDAY_9AM);
  first.handle('press', MONDAY_9AM + 1000);
  first.handle('press', MONDAY_9AM + 31_000);   // rest until +91 s
  await first.flush();

  const second = new App(f.platform);           // new WebView, same storage
  await second.load(MONDAY_9AM + 60_000);
  assert.equal(second.view.kind, 'workout');
  assert.equal(second.active!.phase, 'rest');
  assert.equal(f.frames.at(-1)!.image!.key, 'rest:0:31');

  const third = new App(f.platform);
  await third.load(MONDAY_9AM + 10 * 60_000);
  assert.equal(third.active!.phase, 'set');
  assert.equal(f.head(), 'GO · Set 2/2');
});

test('long press logs actual reps; repeated image failures fall back to a text countdown', async () => {
  const f = fakePlatform({ [DATA_KEY]: encodeData(sampleData()) });
  const app = new App(f.platform);
  await app.load(MONDAY_9AM);
  app.handle('press', MONDAY_9AM + 1000);
  app.handle('hold', MONDAY_9AM + 2000);
  assert.equal(app.view.kind, 'adjust');
  assert.match(f.body(), /Reps done: 10/);
  app.handle('down', MONDAY_9AM + 3000);
  app.handle('down', MONDAY_9AM + 4000);
  app.handle('press', MONDAY_9AM + 5000);
  assert.equal(app.active!.logged[0].reps, 8);
  assert.equal(app.active!.phase, 'rest');
  for (let i = 0; i < 3; i++) app.displayResult(false, true);
  app.tick(MONDAY_9AM + 6000);
  assert.equal(f.frames.at(-1)!.page.kind, 'standard');
  assert.match(f.body(), /^Rest 0:59/);
});

test('a storage read that fails shows a message on the glasses and blocks writes', async () => {
  const f = fakePlatform();
  f.platform.read = async () => { throw new Error('bridge unavailable'); };
  const app = new App(f.platform);
  await assert.rejects(app.load(MONDAY_9AM), /bridge unavailable/);
  app.failLoad('Reading saved data failed: bridge unavailable', MONDAY_9AM);
  assert.equal(f.head(), 'WORKOUT GLASS');
  assert.match(f.body(), /^Saved data could not be read/);
  assert.throws(() => app.setData(app.data), /unreadable/);
  assert.equal(f.store.size, 0);
});

test('editing a logged set in history is saved', async () => {
  const f = fakePlatform({ [DATA_KEY]: encodeData(sampleData()) });
  const app = new App(f.platform);
  await app.load(MONDAY_9AM);
  app.handle('press', MONDAY_9AM + 1000);
  app.handle('press', MONDAY_9AM + 2000);
  app.end(MONDAY_9AM + 3000);
  const id = app.data.history[0].id;
  app.editLoggedSet(id, 0, { reps: 12, weight: 17.5 });
  await app.flush();
  const saved = JSON.parse(f.store.get(DATA_KEY)!).history[0].sets[0];
  assert.deepEqual([saved.reps, saved.weight], [12, 17.5]);
});
