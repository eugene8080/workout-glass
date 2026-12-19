// The workout text parser (src/phone/parser.js). Ported from the original app's tools/parser.test.mjs; the
// tests that used its own programs now use the public starter program.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProgram, parseWorkout, namedWorkoutReply, plannedSets, describe, targetReps, splitSections, joinSections, parseRest } from '../src/phone/parser.js';
import { DEFAULT_PROGRAM_TEXT } from '../src/phone/default-program.js';
import { canonicalName } from '../src/phone/exercise-aliases.js';

const exercise = (line: string) => parseWorkout(line).exercises[0];

test('AI workout replies paste directly with a code fence or a hyphenated title', () => {
  const title = 'Hockey Lower-Body Strength & Conditioning';
  const lines = [
    'Trap bar deadlift, brace hard: 4x5 @ 100kg r2m',
    'Bulgarian split squat, 3s lowering: L 3x6-8, R 3x6-8 r90',
    'Assault bike intervals, 20s sprint / 40s easy: 8 min r0',
  ].join('\n');
  const reply = ['```text', `WORKOUT - ${title}`, lines, '```'].join('\n');
  for (const input of [`${title}\n${lines}`, reply]) {
    const result = parseWorkout(input);
    assert.equal(result.name, title);
    assert.deepEqual(result.warnings, []);
    assert.equal(result.exercises.length, 3);
    assert.equal(result.exercises[0].rest, 120);
    assert.equal(result.exercises[1].layout, 'sides');
    assert.equal(result.exercises[2].seconds, 480);
    assert.equal(result.exercises[2].rest, 0);
  }
});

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

test('1.1.8: a rest written with the sets (r60, r2m, rest 90s, 60s rest) is read and taken out of the target', () => {
  const cases: Array<[string, number | null, Record<string, unknown>]> = [
    ['Barbell curl: 3x10 @ 20kg r60', 60, { sets: 3, target: '10', defaultWeight: 20 }],
    ['Plank: 3x45s r30', 30, { sets: 3, seconds: 45 }],
    ['Side plank: 2x30s each r30', 30, { sets: 2, seconds: 30, layout: 'each' }],
    ['Back squat: 4x6 @ 60kg r2m', 120, { sets: 4, target: '6' }],
    ['Bench press: 4x6 @ 40kg r 1.5 min', 90, { sets: 4, target: '6' }],
    ['Row: 3x8 @ 40kg rest 90s', 90, { sets: 3, target: '8' }],
    ['Row: 3x8 @ 40kg rest 2 minutes', 120, { sets: 3, target: '8' }],
    ['Row: 3x8 @ 40kg 60s rest', 60, { sets: 3, target: '8' }],
    ['Push-up: 2x15 r0', 0, { sets: 2, target: '15' }],
    ['Plank 3x30s r45', 45, { sets: 3, seconds: 30 }],
    ['Curl: 3x10', null, { sets: 3, target: '10' }],
    ['Curl: R 3x10', null, { layout: 'sides', R: 3 }],
    ['Curl: 3x10, slow r60', 60, { sets: 3 }],
  ];
  for (const [line, rest, fields] of cases) {
    const ex = exercise(line);
    assert.equal(ex.rest ?? null, rest, line);
    for (const [k, v] of Object.entries(fields)) assert.equal(ex[k], v, `${line}: ${k}`);
  }
  assert.equal(parseRest('r9999'), 3600, 'capped at an hour');
  assert.equal(parseRest('RPE8'), null);
  assert.equal(parseRest('3x10'), null);
});

test('1.1.8: every starter exercise with more than one set says its rest', () => {
  const program = parseProgram(DEFAULT_PROGRAM_TEXT);
  for (const ex of program.workouts.flatMap(w => w.exercises)) {
    const many = (ex.sets ?? 0) > 1 || ex.layout === 'each' || ex.layout === 'sides';
    if (many) assert.ok(Number.isInteger(ex.rest) && ex.rest >= 30 && ex.rest <= 180, `${ex.name}: rest ${ex.rest}`);
    else assert.equal(ex.rest ?? null, null, `${ex.name}: one set, no rest`);
  }
});

test('sections round-trip through the Workouts page editor', () => {
  const { notes, sections } = splitSections(DEFAULT_PROGRAM_TEXT);
  assert.equal(joinSections(notes, sections), DEFAULT_PROGRAM_TEXT);
  // A line that reads like a header is kept as an exercise.
  const text = joinSections([], [{ dayId: 'mon', name: 'Legs', lines: ['Sunday walk: 20 min'] }]);
  assert.equal(parseProgram(text).days[0].exercises[0].name, 'Sunday walk');
});

test('a pasted workout title names the workout and does not count as an exercise', () => {
  const title = 'WORKOUT - Shoulder Rehab';
  const lines = ['Band external rotation: 2x12', 'Wall slide: 2x10'];
  for (const text of [[title, ...lines], ['```text', title, ...lines, '```']]) {
    const paste = text.join('\r\n');
    assert.deepEqual(namedWorkoutReply(paste), { name: 'Shoulder Rehab', lines });
    assert.equal(parseWorkout(paste).exercises.length, 2);
  }
  const old = ['WORKOUT - New workout', '```text', '- ' + title, ...lines, '```'].join('\n');
  const [section] = splitSections(old).sections;
  assert.equal(section.name, 'Shoulder Rehab');
  assert.deepEqual(section.lines, lines);
  assert.equal(parseProgram(old).workouts[0].exercises.length, 2);
  assert.equal(namedWorkoutReply([title, ...lines, 'WORKOUT - Second', ...lines].join('\n')), null);
});
