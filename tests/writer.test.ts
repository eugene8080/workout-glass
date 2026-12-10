// The glasses display writer, from Workout Glass 0.2.1 (tests adapted from its g2/tests/writer.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_INTERVAL_MS, NativeWriter } from '../src/glass/writer.ts';

function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }

test('slow native writes serialize and discard superseded frames instead of replaying a stale countdown', async () => {
  const pending = deferred(); const calls: string[] = []; let acks = 0;
  const writer = new NativeWriter({ mount: async c => { calls.push(c); await pending.promise; }, update: async c => { calls.push(c); } }, () => acks++, e => { throw e; });
  const first = writer.tick('30:00', 0);
  assert.equal(await writer.tick('29:59', 1000), false);
  assert.equal(await writer.tick('29:58', 2000), false);
  assert.deepEqual(calls, ['30:00']);
  pending.resolve(); await first;
  await writer.tick('29:57', 3000);
  assert.deepEqual(calls, ['30:00', '29:57']); assert.equal(acks, 2);
  assert.equal(await writer.tick('29:57', 4500), false, 'unchanged text is not resent');
});

test('rejected update remounts the current frame on the next second; a failure is not an acknowledgement', async () => {
  const calls: string[] = []; let acks = 0; let failures = 0;
  const writer = new NativeWriter({ mount: async c => { calls.push(`mount ${c}`); }, update: async () => { throw new Error('Bluetooth unavailable'); } }, () => acks++, () => failures++);
  await writer.tick('first', 0); await writer.tick('rejected', 1000); await writer.tick('current', 2000);
  assert.deepEqual(calls, ['mount first', 'mount current']);
  assert.equal(acks, 2); assert.equal(failures, 1);
});

test('reconnect invalidation during an in-flight write requires a fresh page mount', async () => {
  const pending = deferred(); const calls: string[] = [];
  const writer = new NativeWriter({ mount: async c => { calls.push(`mount ${c}`); await pending.promise; }, update: async c => { calls.push(`update ${c}`); } }, () => {}, e => { throw e; });
  const first = writer.tick('old', 0); writer.invalidate(); pending.resolve(); await first;
  await writer.tick('after reconnect', 1000);
  assert.deepEqual(calls, ['mount old', 'mount after reconnect']);
});

test('waitMs tells the loop when the next write is allowed', async () => {
  const writer = new NativeWriter({ mount: async () => {}, update: async () => {} }, () => {}, e => { throw e; });
  assert.equal(writer.waitMs(0), 0);
  await writer.tick('a', 100);
  assert.equal(writer.waitMs(400), MIN_INTERVAL_MS - 300);
  assert.equal(writer.waitMs(1100), 0);
});
