import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toAction } from '../src/glass/input.ts';

test('text-container routing: presses on sysEvent, swipes on textEvent, zero values omitted', () => {
  assert.equal(toAction({ sysEvent: {} }), 'press', 'missing eventType inside sysEvent is CLICK_EVENT');
  assert.equal(toAction({ sysEvent: { eventType: 0 } }), 'press');
  assert.equal(toAction({ sysEvent: { eventType: 3 } }), 'double');
  assert.equal(toAction({ textEvent: { eventType: 1 } }), 'up');
  assert.equal(toAction({ textEvent: { eventType: 2 } }), 'down');
  assert.equal(toAction({ sysEvent: { eventType: 'DOUBLE_CLICK_EVENT' } }), 'double');
  assert.equal(toAction({ listEvent: { eventType: 'SCROLL_BOTTOM' } }), 'down');
});

test('lifecycle, long press and IMU events are never taps', () => {
  assert.equal(toAction({ sysEvent: { eventType: 4 } }), 'foreground-enter');
  assert.equal(toAction({ sysEvent: { eventType: 5 } }), 'foreground-exit');
  assert.equal(toAction({ sysEvent: { eventType: 6 } }), 'exit');
  assert.equal(toAction({ sysEvent: { eventType: 7 } }), 'exit');
  assert.equal(toAction({ sysEvent: { eventType: 9 } }), 'hold');
  assert.equal(toAction({ textEvent: { eventType: 10 } }), 'release');
  assert.equal(toAction({ sysEvent: { eventType: 8, imuData: { x: 1, y: 0, z: 0 } } }), null);
  assert.equal(toAction({ sysEvent: { imuData: { x: 1, y: 0, z: 0 } } }), null);
  assert.equal(toAction({ menuItemClickEvent: { itemID: 1 } }), null);
  assert.equal(toAction({ audioEvent: {} }), null);
  assert.equal(toAction(null), null);
  assert.equal(toAction({ sysEvent: { eventType: 42 } }), null);
});
