// The glasses loop (src/glass/loop.ts): tick timing, gestures (1.1.2: long press acts, a single press only flashes the
// hint) and the root double-press exit.
// A fake clock replaces Date.now, performance.now and setTimeout, so suspension and early or late timer
// callbacks can be simulated exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXIT_FLUSH_GRACE_MS, EXIT_WITH_DIALOG, FLASH_MS, GlassLoop, LONG_PRESS_REARM_MS, TICK_MS, exitWithDialog, type Clock, type GlassSource } from '../src/glass/loop.ts';
import { NativeWriter } from '../src/glass/writer.ts';

class FakeClock implements Clock {
  wall = Date.UTC(2026, 11, 10, 9, 0, 0);
  mono = 0;
  /** Milliseconds by which every timer fires early (WebView timers and the SDK shim do this). */
  early = 0;
  private timers: { at: number; callback: () => void; id: number }[] = [];
  private nextId = 1;
  now(): number { return this.wall; }
  monotonic(): number { return this.mono; }
  setTimeout(callback: () => void, ms: number): unknown {
    const id = this.nextId++;
    // A real timer hop always takes some time, so an early timer still fires at least 1 ms later.
    this.timers.push({ at: this.mono + Math.max(1, ms - this.early), callback, id });
    return id;
  }
  clearTimeout(handle: unknown): void { this.timers = this.timers.filter(t => t.id !== handle); }
  /** Run time forward, firing each due timer at its own time. */
  advance(ms: number): void {
    const end = this.mono + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.timers[0];
      if (!next || next.at > end) break;
      this.timers.shift();
      // An overdue timer (its time passed during a suspension) fires now; time never runs backwards.
      const at = Math.max(next.at, this.mono);
      this.wall += at - this.mono;
      this.mono = at;
      next.callback();
    }
    this.wall += end - this.mono;
    this.mono = end;
  }
  /** The WebView is frozen: time passes and no callback runs. */
  suspend(ms: number): void { this.mono += ms; this.wall += ms; }
  get pending(): number { return this.timers.length; }
}

const settle = () => new Promise<void>(resolve => setImmediate(resolve));

function harness(overrides: Partial<GlassSource> = {}) {
  const clock = new FakeClock();
  const calls: string[] = [];
  const drawn: { content: string; mono: number; kind: 'mount' | 'update' }[] = [];
  let listener: (() => void) | null = null;
  let label = 'start';
  const source: GlassSource = {
    panels(now, flash) { calls.push(`panels ${now}`); return [`T ${label}`, 'A', 'B', 'C', 'D', flash ? '> [hold] done <' : '  [hold] done']; },
    hold() { calls.push('hold'); label = 'held'; listener?.(); },
    swipe(direction) { calls.push(`swipe ${direction}`); label = `swiped ${direction}`; listener?.(); },
    subscribe(fn) { listener = fn; return () => { listener = null; }; },
    ...overrides,
  };
  const writer = new NativeWriter({
    async mount(content) { drawn.push({ content, mono: clock.mono, kind: 'mount' }); },
    async update(content) { drawn.push({ content, mono: clock.mono, kind: 'update' }); },
  }, () => {}, error => { throw error; });
  const exits: number[] = [];
  const bridge = { async shutDownPageContainer(mode?: number) { exits.push(mode ?? -1); return true; } };
  let flushes = 0;
  let flushResult: Promise<void> = Promise.resolve();
  const logs: string[] = [];
  const ticks: number[] = [];
  const loop = new GlassLoop({
    source, writer, clock, exit: exitWithDialog(bridge),
    flush: () => { flushes++; return flushResult; },
    onTick: now => { ticks.push(clock.mono); calls.push(`tick ${now}`); },
    log: (kind, detail) => logs.push(`${kind}${detail ? ' ' + detail : ''}`),
  });
  return { clock, calls, drawn, loop, exits, logs, ticks, flushes: () => flushes,
    setFlush(result: Promise<void>) { flushResult = result; } };
}

test('one tick per second against monotonic time, even when timers fire early', async () => {
  const h = harness();
  h.clock.early = 15;
  h.loop.start();
  for (let i = 0; i < 10; i++) { h.clock.advance(250); await settle(); }
  h.clock.advance(2500); await settle();
  assert.equal(h.loop.ticks, 6, 'first tick at start, then one per whole second over 5 s');
  for (let i = 1; i < h.ticks.length; i++) assert.ok(h.ticks[i] - h.ticks[i - 1] >= TICK_MS, `gap ${h.ticks[i] - h.ticks[i - 1]}`);
  assert.equal(h.clock.pending, 1, 'exactly one tick timer is ever scheduled');
  h.loop.stop();
  assert.equal(h.clock.pending, 0);
});

test('after a suspension the loop draws once from the wall clock, with no burst of catch-up ticks', async () => {
  const h = harness();
  h.loop.start();
  h.clock.advance(1000); await settle();
  const before = h.loop.ticks;
  h.clock.suspend(15 * 60_000);
  h.clock.advance(0); await settle();
  assert.equal(h.loop.ticks, before + 1);
  assert.equal(h.calls.filter(c => c.startsWith('panels')).at(-1), `panels ${h.clock.wall}`, 'drawn with the current wall clock');
  h.clock.advance(999); await settle();
  assert.equal(h.loop.ticks, before + 1, 'the next tick is a full second after the late one');
  h.clock.advance(1); await settle();
  assert.equal(h.loop.ticks, before + 2);
});

const actions = (h: ReturnType<typeof harness>) => h.calls.filter(c => c === 'hold' || c.startsWith('swipe'));
const frame = (content: string): { panels: string[]; flash: boolean } => JSON.parse(content);

test('long press and swipes reach the source; the change is drawn as soon as the writer allows', async () => {
  const h = harness();
  h.loop.start(); await settle();
  assert.equal(h.drawn[0].kind, 'mount');
  h.clock.advance(300);
  assert.equal(h.loop.handle({ sysEvent: { eventType: 9 } }), 'hold');
  assert.equal(h.loop.handle({ sysEvent: { eventType: 10 } }), 'release');
  assert.equal(h.loop.handle({ textEvent: { eventType: 1 } }), 'up');
  assert.equal(h.loop.handle({ textEvent: { eventType: 2 } }), 'down');
  assert.deepEqual(actions(h), ['hold', 'swipe -1', 'swipe 1']);
  assert.equal(h.loop.holds, 1);
  await settle();
  assert.equal(h.drawn.length, 1, 'still inside the one-per-second limit');
  h.clock.advance(700); await settle();
  assert.equal(h.drawn.length, 2);
  assert.match(h.drawn[1].content, /swiped 1/);
  assert.equal(h.drawn[1].mono, 1000, 'drawn at the first allowed moment, not a second later');
});

test('a single press logs nothing: it only flashes the hint for 1 to 2 s, without moving anything', async () => {
  const h = harness();
  h.loop.start(); await settle();
  h.clock.advance(1000); await settle();
  const before = h.drawn.length;
  assert.equal(h.loop.handle({ sysEvent: {} }), 'press', 'a missing eventType is CLICK_EVENT');
  assert.equal(h.loop.handle({ sysEvent: { eventType: 0, eventSource: 2 } }), 'press', 'a press from the ring');
  assert.deepEqual(actions(h), [], 'no action at all');
  assert.equal(h.loop.holds, 0);
  assert.equal(h.loop.flashing, true);
  await settle();
  h.clock.advance(1000); await settle();
  const on = h.drawn.slice(before).find(d => frame(d.content).flash);
  assert.ok(on, 'the flash is drawn');
  assert.equal(frame(on.content).panels[5], '> [hold] done <');
  // Only the hint changed: the other panels are exactly as before the press.
  assert.deepEqual(frame(on.content).panels.slice(0, 5), frame(h.drawn[before - 1].content).panels.slice(0, 5));
  // The flash ends at the first tick at least FLASH_MS after the press.
  for (let t = 0; t < 2000; t += 100) { h.clock.advance(100); await settle(); }
  const last = frame(h.drawn.at(-1)!.content);
  assert.equal(last.flash, false);
  assert.equal(last.panels[5], '  [hold] done');
  const offAt = h.drawn.find(d => d.mono > on.mono && !frame(d.content).flash)!.mono;
  assert.ok(offAt - on.mono >= FLASH_MS && offAt - on.mono <= 2 * TICK_MS, `flash shown for ${offAt - on.mono} ms`);
  assert.equal(h.loop.flashing, false);
});

test('one long press acts once: a repeated LONG_PRESS before the release is ignored, the release re-arms', async () => {
  const h = harness();
  h.loop.start();
  h.loop.handle({ sysEvent: { eventType: 'LONG_PRESS_EVENT', eventSource: 1 } });
  h.clock.advance(400);
  h.loop.handle({ sysEvent: { eventType: 9 } }); // the same finger, still down
  assert.deepEqual(actions(h), ['hold']);
  h.loop.handle({ sysEvent: { eventType: 'LONG_PRESS_RELEASE_EVENT' } });
  h.clock.advance(300);
  h.loop.handle({ sysEvent: { eventType: 9, eventSource: 2 } }); // a new long press, from the ring
  assert.deepEqual(actions(h), ['hold', 'hold']);
  // A release that never arrives does not lock the gesture out.
  h.clock.advance(LONG_PRESS_REARM_MS);
  h.loop.handle({ sysEvent: { eventType: 9 } });
  assert.deepEqual(actions(h), ['hold', 'hold', 'hold']);
  assert.equal(h.loop.holds, 3);
  // A long press ends any flash: the action is its own feedback.
  h.loop.handle({ sysEvent: {} });
  assert.equal(h.loop.flashing, true);
  h.loop.handle({ sysEvent: { eventType: 10 } });
  h.loop.handle({ sysEvent: { eventType: 9 } });
  assert.equal(h.loop.flashing, false);
});

test('a gesture between ticks never makes the countdown wait an extra second', async () => {
  // A countdown whose text changes every wall-clock second once a long press starts it.
  let counting = false;
  const h = harness({ panels(now) { return [counting ? `REST ${Math.floor(now / 1000)}` : 'idle', '', '', '', '', '']; },
    hold() { counting = true; } });
  h.loop.start(); await settle();
  h.clock.advance(1300); await settle();       // the tick at 1000 had nothing new to write
  h.loop.handle({ sysEvent: { eventType: 9 } }); // drawn at 1300, between ticks
  await settle();
  for (let i = 0; i < 60; i++) { h.clock.advance(100); await settle(); }
  const writes = h.drawn.map(d => d.mono);
  assert.equal(writes[1], 1300);
  for (let i = 2; i < writes.length; i++) assert.ok(writes[i] - writes[i - 1] <= 1100, `gap ${writes[i] - writes[i - 1]} ms at ${writes[i]}`);
  assert.ok(writes.length >= 7, `${writes.length} writes in 7.3 s`);
});

test('double press on the root page calls shutDownPageContainer(1) after saving, and logs nothing', async () => {
  const h = harness();
  h.loop.start();
  assert.equal(h.loop.handle({ sysEvent: { eventType: 3 } }), 'double');
  await settle();
  assert.deepEqual(h.exits, [EXIT_WITH_DIALOG]);
  assert.equal(EXIT_WITH_DIALOG, 1);
  assert.equal(h.flushes(), 1);
  assert.deepEqual(actions(h), []);
});

test('double press still exits when storage is stalled', async () => {
  const h = harness();
  h.setFlush(new Promise<void>(() => {}));
  h.loop.start();
  h.loop.handle({ sysEvent: { eventType: 'DOUBLE_CLICK_EVENT' } });
  await settle();
  assert.deepEqual(h.exits, []);
  h.clock.advance(EXIT_FLUSH_GRACE_MS); await settle();
  assert.deepEqual(h.exits, [1]);
});

test('foreground enter remounts the page; foreground exit and system exit save', async () => {
  const h = harness();
  h.loop.start(); await settle();
  h.clock.advance(1000); await settle();
  h.clock.advance(1000); await settle();
  assert.equal(h.loop.handle({ sysEvent: { eventType: 4 } }), 'foreground-enter');
  await settle();
  // The page is remounted at the next allowed write, even though the text did not change.
  h.clock.advance(1000); await settle();
  assert.equal(h.drawn.filter(d => d.kind === 'mount').length, 2);
  assert.equal(h.loop.handle({ sysEvent: { eventType: 5 } }), 'foreground-exit');
  assert.equal(h.loop.handle({ sysEvent: { eventType: 7 } }), 'exit');
  assert.equal(h.flushes(), 2);
  assert.deepEqual(h.exits, [], 'a system exit is not answered with another exit request');
});

test('IMU, a lone release and unknown events do nothing', async () => {
  const h = harness();
  h.loop.start();
  assert.equal(h.loop.handle({ sysEvent: { eventType: 8, imuData: { x: 1, y: 0, z: 0 } } }), null);
  assert.equal(h.loop.handle({ sysEvent: { eventType: 10 } }), 'release');
  assert.equal(h.loop.handle({ sysEvent: { eventType: 42 } }), null);
  assert.deepEqual(actions(h), []);
  assert.equal(h.loop.flashing, false);
});

test('an error in the source is logged and the loop keeps running', async () => {
  let fail = true;
  const h = harness({
    hold() { throw new Error('hold failed'); },
    panels() { if (fail) throw new Error('panels failed'); return ['ok', '', '', '', '', '']; },
  });
  h.loop.start();
  h.loop.handle({ sysEvent: { eventType: 9 } });
  assert.ok(h.logs.includes('gesture-error hold failed'));
  assert.ok(h.logs.includes('panels-error panels failed'));
  fail = false;
  h.clock.advance(1000); await settle();
  assert.equal(h.drawn.at(-1)?.content, JSON.stringify({ panels: ['ok', '', '', '', '', ''], flash: false }));
});
