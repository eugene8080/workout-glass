// The workout text parser (src/phone/parser.js). Ported from the original app's tools/parser.test.mjs; the
// tests that used its own programs now use the public starter program.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProgram, parseWorkout, plannedSets, describe, targetReps, splitSections, joinSections } from '../src/phone/parser.js';
import { DEFAULT_PROGRAM_TEXT } from '../src/phone/default-program.js';
import { canonicalName } from '../src/phone/exercise-aliases.js';

const exercise = (line: string) => parseWorkout(line).exercises[0];

test('split squat holds without each get four timed sets on each side', () => {
  for (const parse of [parseWorkout, (text: string) => parseProgram(`THURSDAY\n${text}`).days[3]]) {
    const ex = parse('Split squat isometric: 4x30s').exercises[0];
    assert.equal(ex.seconds, 30);
    assert.deepEqual(plannedSets(ex), ['L', 'R', 'L', 'R', 'L', 'R', 'L', 'R']);
  }
});

test('unambiguous unilateral names infer sides; bilateral names do not', () => {
  for (const name of ['Bulgarian split squat', 'Front-foot-elevated split squat', 'Split-squat isometric', 'Single-leg calf raise', 'SL RDL', 'Single arm row', 'One-arm row']) {
    assert.equal(exercise(`${name}: 3x8`).layout, 'each', name);
  }
  for (const name of ['Wall sit', 'Barbell RDL', 'Calf raise', 'Seated row', 'Leg curl']) {
    assert.equal(exercise(`${name}: 3x8`).layout, 'sets', name);
  }
});

test('explicit side counts win and every per-side suffix preserves the timer', () => {
  assert.deepEqual(plannedSets(exercise('Split squat: L 3x30s, R 2x30s')), ['L', 'L', 'R', 'L', 'R']);
  assert.deepEqual(plannedSets(exercise('Split squat: R 2x30s')), ['R', 'R']);
  for (const suffix of ['each', 'each side', 'per side', '/side']) {
    const ex = exercise(`Hold: 2x30s ${suffix}`);
    assert.equal(ex.seconds, 30, suffix);
    assert.deepEqual(plannedSets(ex), ['L', 'R', 'L', 'R']);
  }
});

test('everyday wording, weights, notes, timed blocks and checklists', () => {
  const squat = exercise('Goblet squat three times 10 at 16 kilos');
  assert.equal(squat.sets, 3); assert.equal(targetReps(squat), 10); assert.equal(squat.defaultWeight, 16); assert.equal(squat.defaultUnit, 'kg');
  const press = exercise('Leg press, 3s lowering: 4x6-8 @ 150lb');
  assert.equal(press.note, '3s lowering'); assert.equal(targetReps(press), 6); assert.equal(press.defaultUnit, 'lb');
  assert.equal(exercise('Bike: 10 min').seconds, 600);
  assert.equal(exercise('Foam roll quads').checklist, true);
  assert.equal(describe(exercise('Side plank: 2x30s each')), '2 × 30s each side');
  assert.equal(canonicalName('RDL'), 'Romanian deadlift');
});

test('the starter program parses without warnings, opens on a usable week, and covers barbell, single-leg and holds', () => {
  const program = parseProgram(DEFAULT_PROGRAM_TEXT);
  assert.deepEqual(program.warnings, []);
  assert.deepEqual(program.workouts.map(w => w.name), ['Legs', 'Push', 'Pull', 'Cardio'], 'the four standard workouts');
  assert.equal(program.days.filter(d => d.exercises.length).length, 4, 'four scheduled days');
  const all = program.workouts.flatMap(w => w.exercises);
  assert.ok(all.some(ex => /squat|deadlift|bench/i.test(ex.name) && !ex.seconds), 'a barbell lift');
  assert.ok(all.some(ex => ex.layout === 'each' && !ex.seconds), 'a single-leg lift');
  assert.ok(all.some(ex => ex.seconds), 'a timed hold');
});

test('sections round-trip through the Workouts page editor', () => {
  const { notes, sections } = splitSections(DEFAULT_PROGRAM_TEXT);
  assert.equal(joinSections(notes, sections), DEFAULT_PROGRAM_TEXT);
  // A line that reads like a header is kept as an exercise.
  const text = joinSections([], [{ dayId: 'mon', name: 'Legs', lines: ['Sunday walk: 20 min'] }]);
  assert.equal(parseProgram(text).days[0].exercises[0].name, 'Sunday walk');
});
