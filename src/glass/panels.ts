// What the glasses show: four corner panels of at most two lines each, as in Workout Glass 0.2.1.
//   top left     the exercise and "Set 2/3 L"
//   top right    the first running timer ("REST 01:23" and its end time), else the app or gym state
//   bottom left  the reps or hold time and weight for the set, and the gym clock
//   bottom right a second timer (left and right sides rest independently), else the next exercise
// Port note: 0.2.1 read the snapshot over the network and showed how fresh it was ("LIVE"); here the
// snapshot is in the same page, so that line shows the next exercise or a gesture hint instead.
import { pxTruncate } from '@evenrealities/pretext';
import { timerPhase } from '../phone/glass-contract.js';
import { WORKOUT_CORNERS } from './layout.ts';

export type Values = { reps: number | null; seconds: number | null; weight: number | null; unit: string | null };
export type Selection = {
  sessionId: string; workout: string; exerciseId: string; name: string; setNumber: number; setCount: number;
  side: 'L' | 'R' | null; completed: boolean; kind: 'reps' | 'hold' | 'checklist'; target: Values; logged: Values; next: string | null;
};
export type Timer = { key: 'both' | 'L' | 'R'; exerciseId: string; name: string; setNumber: number; holdUntil: number | null; restUntil: number | null };
export type Snapshot = {
  gym: { startedAt: number; finishedAt: number | null } | null; selection: Selection | null; timers: Timer[];
};
/** Rest-day choice: a saved workout the wearer can swipe to and press to use today. */
export type Pick = { name: string; exercises: number; position: number; total: number };
/** Extra state the app adds: no workout at all, or every set of the day ticked. */
export type Extra = { pick?: Pick | null; empty?: boolean; allDone?: boolean };

export const duration = (seconds: number): string =>
  `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
export const clock = (at: number): string => new Date(at).toLocaleTimeString('en-GB', { hour12: false });

/** Each panel: at most two lines, each truncated to its corner's width in the firmware font. */
export const fit = (panels: string[]): string[] => panels.map((panel, i) => panel.split('\n').slice(0, 2)
  .map(line => pxTruncate(line, WORKOUT_CORNERS[i].width - 1)).join('\n'));

const left = (until: number, now: number): string => duration(Math.max(0, Math.ceil((until - now) / 1000)));

export function workoutPanels(snapshot: Snapshot, now: number, extra: Extra = {}): string[] {
  const gym = snapshot.gym;
  const finished = gym !== null && gym.finishedAt !== null;
  const elapsed = gym ? duration(Math.floor(Math.max(0, (gym.finishedAt ?? now) - gym.startedAt) / 1000)) : '--:--';
  const gymLine = gym ? `Gym ${elapsed}` : '';
  if (extra.pick) {
    const p = extra.pick;
    return fit(['WORKOUT GLASS\nRest day', `${p.name}\n${p.exercises} exercise${p.exercises === 1 ? '' : 's'}`,
      `Press: use today\n${gymLine}`, `Swipe: change\n${p.position} of ${p.total}`]);
  }
  const s = snapshot.selection;
  if (!s || extra.empty) return fit(['WORKOUT GLASS\nRest day', 'No workouts saved\nAdd one on the phone', gymLine, '']);
  // As in 0.2.1, an ended timer stays on screen as DONE (the cue to start the next set) until the next set.
  const timers = snapshot.timers.map(timer => ({ timer, phase: timerPhase(timer, now) }));
  const first = timers[0];
  const primary = first
    ? [`${first.timer.key === 'both' ? '' : first.timer.key + ' '}${first.phase.phase}${first.phase.phase === 'DONE' ? '' : ' ' + left(first.phase.until!, now)}`,
      `End ${clock(first.phase.until!)}`].join('\n')
    : `${finished ? 'GYM DONE' : 'WORKOUT GLASS'}\n${s.workout}`;
  const exercise = `${s.name}\n${s.completed ? 'Done' : 'Set'} ${s.setNumber}/${s.setCount}${s.side ? ' ' + s.side : ''}`;
  const v = s.logged, target = s.target;
  const reps = v.reps ?? (s.completed ? null : target.reps), seconds = v.seconds ?? (s.completed ? null : target.seconds);
  const weight = v.weight ?? (s.completed ? null : target.weight), unit = v.unit ?? target.unit;
  const values = `${s.kind === 'checklist' ? 'Checklist' : s.kind === 'hold' ? (seconds ?? '--') + 's' : (reps ?? '--') + ' reps'}${weight == null ? '' : ' / ' + weight + (unit ? ' ' + unit : '')}`;
  const metrics = `${values}\n${gymLine}`;
  const others = timers.slice(1).map(({ timer, phase }) => `${timer.key} ${phase.phase}${phase.phase === 'DONE' ? '' : ' ' + left(phase.until!, now)}`);
  const secondary = others.length ? others.join('\n')
    : extra.allDone ? `All sets done\n${finished ? '' : 'Press: finish gym'}`
      : s.next ? `Next\n${s.next}` : s.completed ? 'Last exercise\nPress: finish' : '';
  return fit([primary, exercise, metrics, secondary]);
}

export function encodePanels(panels: string[]): string { return JSON.stringify(panels); }
