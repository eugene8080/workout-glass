// Default exercise photos (src/phone/photos.js). Every exercise in the starter program must match a bundled
// free-exercise-db photo pair, so a first run never shows a line drawing; and the rows must not fall back to the
// bike drawing (src/phone/pictures.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseProgram } from '../src/phone/parser.js';
import { DEFAULT_PROGRAM_TEXT } from '../src/phone/default-program.js';
import { defaultPhoto } from '../src/phone/photos.js';
import { poseFor } from '../src/phone/pictures.js';

// Photo paths are relative to public/ (Vite serves public/ at the app root).
const publicFile = (rel: string) => fileURLToPath(new URL(`../public/${rel}`, import.meta.url));

test('every starter exercise has a bundled photo pair', () => {
  const names = [...new Set(parseProgram(DEFAULT_PROGRAM_TEXT).workouts.flatMap(w => w.exercises.map(ex => ex.name)))];
  assert.ok(names.length >= 10, `starter program lists ${names.length} exercises`);
  for (const name of names) {
    const photo = defaultPhoto(name);
    assert.ok(photo, `${name}: no photo rule matches`);
    for (const rel of [photo.start, photo.end]) assert.ok(existsSync(publicFile(rel)), `${name}: ${rel} is missing`);
  }
});

test('common lift names pick the right photo', () => {
  const cases: Array<[string, string]> = [
    ['Back squat', 'barbell-squat'],
    ['Goblet squat', 'goblet-squat'],
    ['Bodyweight squat', 'bodyweight-squat'],
    ['Bulgarian split squat', 'split-squat-with-dumbbells'],
    ['Bench press', 'barbell-bench-press-medium-grip'],
    ['Overhead press', 'standing-military-press'],
    ['OHP', 'standing-military-press'],
    ['Push-up', 'pushups'],
    ['Press-ups', 'pushups'],
    ['Bent-over row', 'bent-over-barbell-row'],
    ['Dumbbell row', 'one-arm-dumbbell-row'],
    ['Single arm row', 'one-arm-dumbbell-row'],
    ['Plank', 'plank'],
    ['Side plank', 'side-bridge'],
    ['Glute bridge', 'butt-lift-bridge'],
    ['Single-leg calf raise', 'standing-dumbbell-calf-raise'],
    ['Romanian deadlift', 'romanian-deadlift'],
    ['Bike', 'bicycling-stationary'],
    ['Incline dumbbell press', 'incline-dumbbell-press'],
    ['Lateral raise', 'side-lateral-raise'],
    ['Triceps pushdown', 'triceps-pushdown'],
    ['Pull-up', 'pullups'],
    ['Chin-ups', 'pullups'],
    ['Lat pulldown', 'wide-grip-lat-pulldown'],
    ['Face pull', 'face-pull'],
    ['Barbell curl', 'barbell-curl'],
    ['Hammer curl', 'barbell-curl'],
    ['Leg curl', 'lying-leg-curls'],
    ['Nordic curl', 'natural-glute-ham-raise'],
    ['Rowing machine', 'rowing-stationary'],
    ['Treadmill run', 'jogging-treadmill'],
    ['Leg extension', 'leg-extensions'],
    ['Calf raise', 'standing-dumbbell-calf-raise'],
  ];
  for (const [name, slug] of cases) assert.equal(defaultPhoto(name)?.start, `img/exercises/${slug}-0.jpg`, name);
  // No close photo: these keep their drawing.
  for (const name of ['Wall sit', 'Copenhagen side plank', 'Push press']) assert.equal(defaultPhoto(name), null, name);
});

test('weight-room rows are not drawn as a bike; the rowing machine still is', () => {
  for (const name of ['Bent-over row', 'Dumbbell row', 'Seated cable row']) assert.notEqual(poseFor(name), 'bike', name);
  assert.equal(poseFor('Rowing machine'), 'bike');
});

test('photo lookup tolerates spelling and separators without guessing different equipment', () => {
  for (const [label, standard] of [
    ['BENCH–PRESS', 'Bench press'],
    ['Bench pres', 'Bench press'],
    ['Legg press', 'Leg press'],
    ['Goblet sqaut', 'Goblet squat'],
    ['Romanian dead-lift', 'Romanian deadlift'],
    ['R D L', 'Romanian deadlift'],
    ['Rear-foot-elevated split squat', 'Bulgarian split squat'],
    ['Bench press, slow on the way down', 'Bench press'],
  ]) {
    const photo = defaultPhoto(label);
    assert.ok(photo, label);
    assert.deepEqual(photo, defaultPhoto(standard), label);
  }
  for (const label of ['Trap-bar deadlift', 'DB Bench Press', 'Cable bench press', 'Incline barbell bench press', 'Front squat', 'Lateral lunge']) {
    assert.equal(defaultPhoto(label), null, label);
  }
});
