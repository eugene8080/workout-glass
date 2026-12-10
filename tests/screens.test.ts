// Every glasses screen fits its containers: no wrapping, no firmware scrolling, right inset kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getTextWidth, measureTextWrap } from '@evenrealities/pretext';
import { GLYPH_ROWS, SCALE, renderDigits, textWidthCells } from '../src/digits.ts';
import { DISPLAY, REST_PAGE, RIGHT_INSET, STANDARD_PAGE, assertPage, fitSlot, rightAlign } from '../src/layout.ts';
import { buildFrame, MENU_ITEMS, type Frame, type GlassView } from '../src/screens.ts';
import { completeSet, startWorkout, type Active } from '../src/workout.ts';
import { emptyData } from '../src/model.ts';
import { MONDAY_9AM, sampleData } from './fixtures.ts';

function assertFits(frame: Frame): void {
  assertPage(frame.page);
  frame.page.texts.forEach((slot, i) => {
    const content = frame.texts[i];
    const lines = content.split('\n');
    assert.ok(lines.length <= slot.lines, `${slot.name}: ${lines.length} lines > ${slot.lines}`);
    for (const line of lines) {
      assert.ok(getTextWidth(line) <= slot.rect.width - 1, `${slot.name}: "${line}" is ${getTextWidth(line)} px`);
      assert.ok(measureTextWrap(line, slot.rect.width).lineCount <= 1, `${slot.name} wraps: "${line}"`);
    }
    assert.ok(content.length <= 1000, 'create/rebuild text limit');
  });
}

test('page geometry: inside the canvas, right inset kept, one capture container, no overlap', () => {
  for (const page of [STANDARD_PAGE, REST_PAGE]) {
    assert.doesNotThrow(() => assertPage(page));
    for (const slot of page.texts) assert.ok(slot.rect.x + slot.rect.width <= DISPLAY.width - RIGHT_INSET);
    assert.ok(page.texts.length + (page.image ? 1 : 0) <= 12);
  }
  assert.throws(() => assertPage({ ...STANDARD_PAGE, texts: STANDARD_PAGE.texts.map(t => ({ ...t, capture: false })) }), /capture/);
  assert.throws(() => assertPage({ ...REST_PAGE, image: { id: 9, name: 'x', rect: { x: 8, y: 132, width: 40, height: 40 } } }), /overlap/);
});

test('right-aligned status text ends within one space of the container edge', () => {
  const slot = STANDARD_PAGE.texts[1];
  for (const text of ['Week 0/3', 'Week 14/14', 'Ex 12/30 · 1 h 05 min', 'Wed 30 Dec']) {
    const padded = rightAlign(text, slot.rect.width);
    assert.equal(padded.trimStart(), text);
    const slack = slot.rect.width - 1 - getTextWidth(padded);
    assert.ok(slack >= 0 && slack < getTextWidth(' '), `${text}: slack ${slack}`);
  }
  // Long text is cut with an ellipsis instead of wrapping.
  assert.ok(fitSlot(STANDARD_PAGE.texts[2], ['W'.repeat(80)]).endsWith('...'));
});

test('every screen of a full workout fits, including long names and a 30-minute rest', () => {
  const data = sampleData();
  data.routines[0].exercises[0].name = 'Extremely long exercise name that goes on';
  data.routines[0].exercises[0].rest = 1800;
  data.routines[0].name = 'A routine name of the maximum forty chars';
  const views: GlassView[] = [{ kind: 'home', index: 0 }, { kind: 'workout' }, { kind: 'adjust', value: 10 },
    ...MENU_ITEMS.map((_, index) => ({ kind: 'menu' as const, index })),
    { kind: 'finish', summary: { routineName: data.routines[0].name, sets: 120, durationMs: 3_900_000, weekDone: 14, weekTarget: 14, streak: 52, at: MONDAY_9AM } },
    { kind: 'message', title: 'WORKOUT GLASS', lines: ['Saved data could not be read.', 'Open Workout Glass on your phone', 'to copy it or restore a backup.'] }];
  let active: Active = startWorkout(data.routines[0], MONDAY_9AM, 'wk-fit');
  for (const view of views) assertFits(buildFrame({ data, active, view, now: MONDAY_9AM + 1000, bigDigits: true }));
  const result = completeSet(active, MONDAY_9AM + 1000);
  assert.equal(result.kind, 'continue');
  active = result.active;
  const rest = buildFrame({ data, active, view: { kind: 'workout' }, now: MONDAY_9AM + 1000, bigDigits: true });
  assertFits(rest);
  assert.equal(rest.image!.key, 'rest:30:00');
  assertFits(buildFrame({ data, active, view: { kind: 'workout' }, now: MONDAY_9AM + 1000, bigDigits: false }));
  assertFits(buildFrame({ data: emptyData(), active: null, view: { kind: 'home', index: 0 }, now: MONDAY_9AM, bigDigits: true }));
});

test('hint lines are never cut short', () => {
  const data = sampleData();
  const active = startWorkout(data.routines[0], MONDAY_9AM, 'wk-hint');
  const resting = completeSet(active, MONDAY_9AM + 1000).active;
  for (const [a, view] of [[null, { kind: 'home', index: 0 }], [active, { kind: 'workout' }], [resting, { kind: 'workout' }],
    [active, { kind: 'menu', index: 0 }], [active, { kind: 'adjust', value: 3 }]] as [Active | null, GlassView][]) {
    const hint = buildFrame({ data, active: a, view, now: MONDAY_9AM + 2000, bigDigits: true }).texts[3];
    assert.ok(!hint.includes('...'), hint);
  }
});

test('big digits: pure on/off pixels, centred, sized for the rest image container', () => {
  const { width, height } = REST_PAGE.image!.rect;
  const pixels = renderDigits('30:00', width, height);
  assert.equal(pixels.length, width * height);
  assert.ok(pixels.every(p => p === 0 || p === 255));
  assert.ok(textWidthCells('30:00') * SCALE <= width && GLYPH_ROWS * SCALE <= height);
  // Columns at the far left and right stay dark: the digits are centred with a margin.
  for (let y = 0; y < height; y++) {
    assert.equal(pixels[y * width], 0);
    assert.equal(pixels[y * width + width - 1], 0);
  }
  const lit = (text: string) => renderDigits(text, width, height).filter(Boolean).length;
  assert.ok(lit('1:00') > 0 && lit('1:00') !== lit('0:59'));
  assert.throws(() => renderDigits('100:00', width, height), /does not fit/);
});
