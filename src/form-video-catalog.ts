/// <reference types="vite/client" />
import gobletSquat from './media/goblet-squat.mp4?url';
import backSquat from './media/back-squat.mp4?url';
import benchPress from './media/bench-press.mp4?url';
import deadlift from './media/deadlift.mp4?url';
import shoulderPress from './media/shoulder-press.mp4?url';
import barbellRow from './media/barbell-row.mp4?url';

export type FormClip = {
  title: string;
  url: string;
  source: string;
  credit: string;
  license: { name: string; url: string };
  cues: readonly { time: number; line: string }[];
};

const attribution = { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' };
const shareAlike = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const commons = 'https://commons.wikimedia.org/wiki/File:';

function fitnessScape(title: string, url: string, file: string, start: string,
  second: [number, string], third: [number, string]): FormClip {
  return { title, url, source: commons + file + '_-_exercise_demonstration_video.webm', credit: 'FitnessScape',
    license: attribution,
    cues: [{ time: third[0], line: third[1] }, { time: second[0], line: second[1] }, { time: 0, line: start }] };
}

const clips: readonly { names: RegExp; clip: FormClip }[] = [
  { names: /^(?:(?:kettlebell|kb) )?goblet squats?(?: \((?:kettlebell|kb)\))?$/, clip: {
    title: 'Kettlebell goblet squat', url: gobletSquat, source: commons + 'Kettlebell_Goblet_Squat.webm',
    credit: 'Cavemantraining', license: shareAlike,
    cues: [{ time: 5, line: 'Stand tall' }, { time: 1.1, line: 'Lower with control' }, { time: 0, line: 'Start tall' }],
  } },
  { names: /^(?:barbell )?back squats?$/, clip: fitnessScape('Barbell back squat', backSquat, 'Squat',
    'Start tall', [1.2, 'Lower with control'], [2.75, 'Stand tall']) },
  { names: /^(?:flat )?(?:barbell )?bench press$/, clip: fitnessScape('Barbell bench press', benchPress, 'Bench_press',
    'Keep feet planted', [1, 'Press the bar up'], [1.7, 'Lower with control']) },
  { names: /^(?:(?:conventional|barbell) )?deadlifts?$/, clip: fitnessScape('Barbell deadlift', deadlift, 'Deadlift',
    'Set up at the bar', [1.35, 'Stand tall'], [2.76, 'Lower with control']) },
  { names: /^(?:(?:standing )?(?:barbell )?(?:shoulder|overhead) press|ohp)$/, clip: fitnessScape(
    'Barbell overhead press', shoulderPress, 'Shoulder_press', 'Bar overhead',
    [0.9, 'Lower with control'], [2.45, 'Press overhead']) },
  { names: /^(?:barbell rows?|(?:barbell )?bent.over (?:barbell )?rows?)$/, clip: fitnessScape(
    'Barbell bent-over row', barbellRow, 'Bent-over_row', 'Hold the hip hinge',
    [0.9, 'Lower the bar'], [1.65, 'Row toward your torso']) },
];

export function formClip(exercise: string): FormClip | undefined {
  const name = exercise.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[‐‑–]/g, '-');
  return clips.find(entry => entry.names.test(name))?.clip;
}
