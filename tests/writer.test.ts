import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NativeWriter, StateWriter, type NativeTransport } from '../src/writer.ts';
import { REST_PAGE, STANDARD_PAGE } from '../src/layout.ts';
import type { Frame } from '../src/screens.ts';

function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }

const standard = (body: string, head = 'H'): Frame => ({ page: STANDARD_PAGE, texts: [head, 'S', body, 'F'], image: null });
const rest = (clock: string): Frame => ({ page: REST_PAGE, texts: ['REST', 'S', 'Next', 'F'], image: { key: clock, pixels: () => new Uint8Array(4) } });

function recorder(options: { gate?: Promise<void>; failText?: () => boolean } = {}) {
  const calls: string[] = [];
  const transport: NativeTransport = {
    async mount(frame) { calls.push(`mount ${frame.page.kind} ${frame.texts[2]}${frame.image ? ' ' + frame.image.key : ''}`); await options.gate; },
    async updateText(frame, i) { if (options.failText?.()) throw new Error('rejected'); calls.push(`text ${i} ${frame.texts[i]}`); },
    async updateImage(frame) { calls.push(`image ${frame.image!.key}`); },
  };
  return { calls, transport };
}

test('first frame mounts; same layout sends only changed containers and changed images', async () => {
  const { calls, transport } = recorder();
  let acks = 0;
  const writer = new NativeWriter(transport, () => acks++, e => { throw e; });
  writer.request(standard('a'));
  await writer.settle();
  writer.request(standard('b'));
  await writer.settle();
  writer.request(standard('b'));          // unchanged: no call at all
  await writer.settle();
  writer.request(rest('0:59'));            // layout change: rebuild with image
  await writer.settle();
  writer.request(rest('0:58'));            // same layout: image only
  await writer.settle();
  assert.deepEqual(calls, ['mount standard a', 'text 2 b', 'mount rest Next 0:59', 'image 0:58']);
  assert.equal(acks, 4);
});

test('a slow write never builds a backlog: only the latest frame follows it', async () => {
  const gate = deferred();
  const { calls, transport } = recorder({ gate: gate.promise });
  const writer = new NativeWriter(transport, () => {}, e => { throw e; });
  writer.request(standard('first'));
  for (const body of ['2', '3', '4', 'latest']) writer.request(standard(body));
  gate.resolve();
  await writer.settle();
  assert.deepEqual(calls, ['mount standard first', 'text 2 latest']);
});

test('a rejected update forgets the page and the next frame remounts', async () => {
  let fail = true;
  const { calls, transport } = recorder({ failText: () => { const f = fail; fail = false; return f; } });
  let failures = 0;
  const writer = new NativeWriter(transport, () => {}, () => failures++);
  writer.request(standard('a'));
  await writer.settle();
  writer.request(standard('b'));
  await writer.settle();
  writer.request(standard('b'));
  await writer.settle();
  assert.equal(failures, 1);
  assert.deepEqual(calls, ['mount standard a', 'mount standard b']);
});

test('invalidate during an in-flight mount forces a fresh mount', async () => {
  const gate = deferred();
  const { calls, transport } = recorder({ gate: gate.promise });
  const writer = new NativeWriter(transport, () => {}, e => { throw e; });
  writer.request(standard('old'));
  writer.invalidate();
  gate.resolve();
  await writer.settle();
  writer.request(standard('old'));
  await writer.settle();
  assert.deepEqual(calls, ['mount standard old', 'mount standard old']);
});

test('storage writer keeps one write in flight and only the latest pending snapshot', async () => {
  const pending = deferred(); const values: string[] = [];
  const writer = new StateWriter(async raw => { values.push(raw); if (values.length === 1) await pending.promise; });
  writer.enqueue('old'); writer.enqueue('superseded'); const saved = writer.save('latest');
  assert.deepEqual(values, ['old']);
  pending.resolve(); await saved;
  assert.deepEqual(values, ['old', 'latest']);
  await writer.flush();
});

test('a stalled storage write holds one pending snapshot however many changes arrive', () => {
  const never = deferred(); let writes = 0;
  const writer = new StateWriter(async () => { writes++; await never.promise; });
  writer.enqueue('stalled');
  for (let i = 0; i < 10_000; i++) writer.enqueue(`change ${i}`);
  assert.deepEqual(writer.status, { pending: 1, inFlight: 1, waiters: 0, acknowledged: 0 });
  assert.equal(writes, 1);
});

test('a rejected storage write is reported and a later save retries the current state', async () => {
  const values: string[] = []; let reject = true; const errors: unknown[] = [];
  const writer = new StateWriter(async raw => { values.push(raw); if (reject) throw new Error('full'); }, e => errors.push(e));
  await assert.rejects(writer.save('a'), /full/);
  reject = false;
  await writer.save('b');
  assert.deepEqual(values, ['a', 'b']);
  assert.equal(errors.filter(Boolean).length, 1);
});
