import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRx, parseRoutineText, parseSeconds } from '../src/parser.ts';
import { defaultSettings, validateData, emptyData } from '../src/model.ts';

const settings = { ...defaultSettings(), unit: 'kg' as const, rest: 75 };
const pick = (e: Record<string, unknown>) => ({ name: e.name, sets: e.sets, mode: e.mode, target: e.target, weight: e.weight, unit: e.unit, rest: e.rest, eachSide: e.eachSide });

test('reads a pasted routine in everyday wording', () => {
  const text = [
    'Upper body',
    'Bench press: 3x8 @ 40kg, rest 2 min',
    '- Pull-ups 3 sets of 6',
    '2. Lunges: three times 10 each side at 10 kilos',
    '* Plank: 2 x 45 seconds',
    'Row: 3x8-12 @ 50 lb',
  ].join('\n');
  const { routine, warnings, problems } = parseRoutineText(text, settings);
  assert.deepEqual(problems, []);
  assert.ok(routine);
  assert.equal(routine.name, 'Upper body');
  assert.deepEqual(routine.exercises.map(pick), [
    { name: 'Bench press', sets: 3, mode: 'reps', target: 8, weight: 40, unit: 'kg', rest: 120, eachSide: false },
    { name: 'Pull-ups', sets: 3, mode: 'reps', target: 6, weight: null, unit: 'kg', rest: 75, eachSide: false },
    { name: 'Lunges', sets: 3, mode: 'reps', target: 10, weight: 10, unit: 'kg', rest: 75, eachSide: true },
    { name: 'Plank', sets: 2, mode: 'seconds', target: 45, weight: null, unit: 'kg', rest: 75, eachSide: false },
    { name: 'Row', sets: 3, mode: 'reps', target: 12, weight: 50, unit: 'lb', rest: 75, eachSide: false },
  ]);
  assert.ok(warnings.some(w => /range was read as its top value \(12\)/.test(w)));
  assert.deepEqual(validateData({ ...emptyData(), routines: [routine] }).problems, [], 'the result is a valid routine');
});

test('lines without sets are flagged; empty text is refused', () => {
  const { routine, warnings } = parseRoutineText('Squat: 5x5 @ 60kg\nFarmer carry', settings);
  assert.equal(routine?.name, 'Pasted routine');
  assert.equal(routine?.exercises.length, 2);
  assert.ok(warnings.some(w => /Line 2: no sets found for "Farmer carry"/.test(w)));
  assert.match(parseRoutineText('  \n ', settings).problems[0], /Paste at least one exercise/);
  assert.match(parseRoutineText('Just a title', settings).problems[0], /No exercise lines/);
});

test('limits are enforced and odd loads are rounded to 0.25', () => {
  const { routine, warnings } = parseRoutineText('Curl: 40x10 @ 12.3kg', settings);
  assert.equal(routine?.exercises[0].sets, 20);
  assert.equal(routine?.exercises[0].weight, 12.25);
  assert.ok(warnings.some(w => /sets limited to 20/.test(w)));
});

test('wording normaliser and time reader', () => {
  assert.equal(normalizeRx('Squat 10 reps x 3 sets with 60 kilos'), 'Squat 3x10 @ 60kg');
  assert.equal(normalizeRx('Hold 30 seconds'), 'Hold 30s');
  assert.equal(parseSeconds('2 min'), 120);
  assert.equal(parseSeconds('30-45s'), 45);
  assert.equal(parseSeconds('10'), null);
});
