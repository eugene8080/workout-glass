// What the glasses show: the corner panels of Workout Glass 0.2.1, with the 1.1.1 set list, the 1.1.2 hint and
// the 1.1.3 top-centre timer.
//   top centre   the first running timer ("REST 01:23" and its end time), centred on x 288 (1.1.3: it was top
//                right); empty while no timer runs, "GYM DONE" once the gym is finished
//   top left     the exercise and "Set 2/3 L", cut with an ellipsis before the timer
//   top right    the gym clock ("Gym 12:34", or "WORKOUT GLASS" before the gym starts) and the workout name
//                (1.1.3: the gym clock moved up from its own line under the timer)
//   set list     bottom left, growing upward: every set of the exercise, one line per set (1.1.1); when they do
//                not fit, the oldest done sets fold into one line "- N done" (1.1.4)
//   bottom right a second timer (left and right sides rest independently), else the next exercise
//   hint         bottom centre: what a long press does now ("[hold] done"); empty when it does nothing (1.1.2)
// Port note: 0.2.1 read the snapshot over the network and showed how fresh it was ("LIVE"); here the
// snapshot is in the same page, so that line shows the next exercise instead.
import { getTextWidth, pxTruncate } from '@evenrealities/pretext';
import { timerPhase } from '../phone/glass-contract.js';
import { DISPLAY, HINT_LINE, PANEL_LINES, SET_LIST, SET_LIST_LINES, WORKOUT_CORNERS } from './layout.ts';

export type Values = { reps: number | null; seconds: number | null; weight: number | null; unit: string | null };
/** One set: logged values when done; for a set to do, the target or prefill the phone page shows. */
export type GlassSet = Values & { side: 'L' | 'R' | null; done: boolean };
export type Selection = {
  sessionId: string; workout: string; exerciseId: string; name: string; setNumber: number; setCount: number;
  side: 'L' | 'R' | null; completed: boolean; kind: 'reps' | 'hold' | 'checklist'; target: Values; logged: Values; next: string | null;
  /** Every set of the exercise in the order they are done, and the index of the selected one. */
  sets?: GlassSet[]; current?: number | null;
};
export type Timer = { key: 'both' | 'L' | 'R'; exerciseId: string; name: string; setNumber: number; holdUntil: number | null; restUntil: number | null; holdFrom?: number | null };
export type Snapshot = {
  gym: { startedAt: number; finishedAt: number | null } | null; selection: Selection | null; timers: Timer[];
};
/** Rest-day choice: a saved workout the wearer can swipe to and long-press to use today. */
export type Pick = { name: string; exercises: number; position: number; total: number };

/**
 * 1.1.2: what a long press does now, shown at the bottom centre. A single press logs nothing; it only flashes
 * this line. The texts are the developer's ("[hold] done", "[hold] skip rest", "[hold] start",
 * "[hold] use workout"), plus the two other things a press did in 1.1.1: move on when the exercise is done,
 * and finish the gym after the last set.
 */
export const HINT = {
  done: '[hold] done',
  skip: '[hold] skip rest',
  start: '[hold] start',
  use: '[hold] use workout',
  next: '[hold] next exercise',
  finish: '[hold] finish gym',
} as const;
export type HintAction = keyof typeof HINT;
/** The marks drawn around the hint words while it flashes; they replace spaces, so the words do not move. */
export const FLASH_MARK = { before: '> ', after: ' <' } as const;

/**
 * Extra state the app adds: no workout at all, every set of the day ticked, what a long press does now
 * (null: nothing), and whether the hint is flashing after a single press.
 */
export type Extra = { pick?: Pick | null; empty?: boolean; allDone?: boolean; hint?: HintAction | null; flash?: boolean };

export const duration = (seconds: number): string =>
  `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
export const clock = (at: number): string => new Date(at).toLocaleTimeString('en-GB', { hour12: false });

/** Markers of the set list, as the wearer asked: done, current, still to do. */
export const MARK = { done: '-', current: '/', future: 'o' } as const;

/**
 * Each panel: at most as many lines as its box holds, each truncated to the box width in the firmware font.
 * Empty lines are kept: they push the set list down to the bottom-left corner.
 */
export const fit = (panels: string[]): string[] => panels.map((panel, i) => panel.split('\n').slice(0, PANEL_LINES[i])
  .map(line => (line ? pxTruncate(line, WORKOUT_CORNERS[i].width - 1) : line)).join('\n'));

/**
 * Anchor a block of lines to the bottom of the set list box: the last line sits on the bottom line of the
 * display's corners (level with the bottom-right corner's last line), and the list grows upward.
 */
export const bottomAligned = (lines: string[], height = SET_LIST_LINES): string =>
  [...Array(Math.max(0, height - lines.length)).fill(''), ...lines.slice(-height)].join('\n');
/** Widest set line that fits the list column (one pixel spare, as fit() leaves). */
export const SET_LINE_MAX = SET_LIST.width - 1;

const left = (until: number, now: number): string => duration(Math.max(0, Math.ceil((until - now) / 1000)));

/**
 * One timer's first line. A rest counts down ("REST 01:27"). A timed set counts UP from its start, "ELAPSED 00:15"
 * up to its length (1.1.8; the developer, starting a 20-minute bike: "change HOLD to ELAPSED so it works for all
 * exercises which involve time elapsed"); its end time stays on the line below. A snapshot saved before 1.1.8 has
 * no start time, so its timed set shows the time left as "TIME 00:45". An ended timer is "DONE".
 */
export function timerLine(timer: Timer, phase: { phase: 'HOLD' | 'REST' | 'DONE'; until: number | null }, now: number, prefix: string): string {
  if (phase.phase === 'DONE') return `${prefix}DONE`;
  if (phase.phase === 'REST') return `${prefix}REST ${left(phase.until!, now)}`;
  if (typeof timer.holdFrom === 'number' && timer.holdUntil !== null) {
    const total = Math.round((timer.holdUntil - timer.holdFrom) / 1000);
    return `${prefix}ELAPSED ${duration(Math.min(total, Math.max(0, Math.floor((now - timer.holdFrom) / 1000))))}`;
  }
  return `${prefix}TIME ${left(phase.until!, now)}`;
}
/** 102.5 -> "102.5", 60 -> "60": at most two decimals, no trailing zeros. */
const num = (n: number): string => String(Math.round(n * 100) / 100);

/**
 * What one set is, in the wearer's short form: "5 x 60kg" (plain ASCII x, no space before the unit), "5 reps"
 * for bodyweight, "30 s" for a timed hold.
 */
export function setText(set: Values, kind: Selection['kind'], withUnit = true): string {
  if (kind === 'hold') return `${set.seconds == null ? '--' : num(set.seconds)} s`;
  if (kind === 'checklist') return 'Tick off';
  const reps = set.reps == null ? '--' : num(set.reps);
  return set.weight ? `${reps} x ${num(set.weight)}${withUnit && set.unit ? set.unit : ''}` : `${reps} reps`;
}

/**
 * One line: marker, then L or R for one-sided work, then the set. A line too wide for the column (heavy plates,
 * lb, a side letter) drops its unit first; anything still too wide is cut by fit().
 */
export function setLine(set: GlassSet, kind: Selection['kind'], current: boolean): string {
  const marker = set.done ? MARK.done : current ? MARK.current : MARK.future;
  const line = (withUnit: boolean): string => `${marker} ${set.side ? set.side + ' ' : ''}${setText(set, kind, withUnit)}`;
  const full = line(true);
  return getTextWidth(full) <= SET_LINE_MAX ? full : line(false);
}

/**
 * 1.1.4: the line that stands for the oldest done sets once the list is folded, "- 5 done". N counts set lines,
 * so in one-sided work each side counts (1L and 1R folded: "- 2 done").
 */
export const foldLine = (n: number): string => `${MARK.done} ${n} done`;
/** Folding one set line into one fold line gains nothing, so a fold always takes at least two. */
export const MIN_FOLD = 2;

/**
 * The set list, one line per set, at most `budget` lines (7 here; fewer where a status line takes room). When
 * the lines do not fit (1.1.4, from the developer's G2 test: "runs out of space past 6 sets"):
 *   1. Fold the oldest done sets before the current set into one line "- N done", as few as make the list fit
 *      (at least two). The most recent done set before the current set keeps its own line; the current set and
 *      every set after it keep theirs. The fold line takes the place of the oldest folded set.
 *   2. Only when folding every set it may take still leaves too many lines: fold them all (if that is at least
 *      two) and cut the furthest sets to come into "+N more" at the end.
 *   3. Only when even that cannot show the current set (sets still to do before it, or a budget of two or three
 *      lines): the 1.1.1 window, the current set and the one before it, ending "+N more" for every set left out.
 */
export function setListLines(sel: Selection, budget = SET_LIST_LINES): string[] {
  const sets = sel.sets ?? [];
  if (!sets.length || budget < 1) return [];
  const current = sel.current != null && sel.current < sets.length ? sel.current : Math.max(0, sets.findIndex(s => !s.done));
  const lines = sets.map((set, i) => setLine(set, sel.kind, i === current));
  if (lines.length <= budget) return lines;

  // Sets that may fold: the done sets before the current one, oldest first, less the most recent of them.
  const foldable = sets.slice(0, current).flatMap((set, i) => (set.done ? [i] : [])).slice(0, -1);
  /** The list with the `k` oldest foldable sets replaced by one fold line where the oldest of them was. */
  const folded = (k: number): string[] => {
    const gone = new Set(foldable.slice(0, k));
    return lines.flatMap((line, i) => (!gone.has(i) ? [line] : i === foldable[0] ? [foldLine(k)] : []));
  };
  // Folding k lines into one saves k - 1, so the fewest that fit is k = lines - budget + 1. The list is longer
  // than the budget here, so that k is already at least MIN_FOLD.
  const fewest = lines.length - budget + 1;
  if (fewest <= foldable.length) return folded(fewest);

  // 2. Fold all that may fold, then cut the end. The current set must stay above the "+N more" line.
  const most = foldable.length >= MIN_FOLD ? folded(foldable.length) : lines;
  const at = foldable.length >= MIN_FOLD ? current - foldable.length + 1 : current;
  const room = budget - 1;
  if (at < room) return [...most.slice(0, room), `+${most.length - room} more`];

  // 3. The 1.1.1 window over the unfolded lines: the current set, and the set before it when there is room.
  if (room < 1) return [lines[current]];
  const start = Math.max(0, Math.min(current - (room > 1 ? 1 : 0), lines.length - room));
  return [...lines.slice(start, start + room), `+${lines.length - room} more`];
}

const spaces = (n: number): string => ' '.repeat(n);
/** How far a prefix pushes the words right, in the firmware font (kerning with the first letter included). */
const offsetOf = (prefix: string, words: string): number => getTextWidth(prefix + words) - getTextWidth(words);
const hintCache = new Map<string, string>();

/**
 * The hint line, laid out in the G2 firmware font. SDK 0.0.16 text has no alignment, so the words are padded
 * with spaces: centred on the display's centre line (x 288) when they fit, else moved left just enough for the
 * flashing form to fit the box. The flashing form puts the marks where spaces were, choosing the number of
 * spaces so that the words start at exactly the same pixel: a flash never moves anything.
 */
export function hintLine(words: string, flash: boolean): string {
  if (!words) return '';
  const key = `${flash ? 1 : 0}${words}`;
  const cached = hintCache.get(key);
  if (cached !== undefined) return cached;
  const room = HINT_LINE.width - 1; // one pixel spare, as fit() leaves
  const ideal = DISPLAY.width / 2 - HINT_LINE.x - getTextWidth(words) / 2;
  const flashed = (m: number): string => `${spaces(m)}${FLASH_MARK.before}${words}${FLASH_MARK.after}`;
  // Candidate pairs: n spaces at rest, m spaces plus the mark when flashing, with the words at the same offset.
  let best: { n: number; m: number | null; miss: number } | null = null;
  for (let n = 0; getTextWidth(spaces(n) + words) <= room; n++) {
    const offset = offsetOf(spaces(n), words);
    let m: number | null = null;
    for (let k = 0; k <= n && getTextWidth(flashed(k)) <= room; k++) {
      if (offsetOf(spaces(k) + FLASH_MARK.before, words) === offset) { m = k; break; }
    }
    // Prefer a pair whose flash keeps the words still; among those, the one nearest the centre line.
    const miss = Math.abs(offset - ideal) + (m === null ? 10_000 : 0);
    if (!best || miss < best.miss) best = { n, m, miss };
  }
  if (!best) throw new Error(`Hint "${words}" does not fit the hint line`);
  // No still pair at all (never the case for the texts above): flash by brightness only.
  const line = flash && best.m !== null ? flashed(best.m) : spaces(best.n) + words;
  hintCache.set(key, line);
  return line;
}

export function workoutPanels(snapshot: Snapshot, now: number, extra: Extra = {}): string[] {
  const gym = snapshot.gym;
  const finished = gym !== null && gym.finishedAt !== null;
  const elapsed = gym ? duration(Math.floor(Math.max(0, (gym.finishedAt ?? now) - gym.startedAt) / 1000)) : '--:--';
  // Top right, line 1: the gym clock, or the app's name before the gym starts.
  const gymLine = gym ? `Gym ${elapsed}` : 'WORKOUT GLASS';
  const hint = hintLine(extra.hint ? HINT[extra.hint] : '', !!extra.flash);
  if (extra.pick) {
    const p = extra.pick;
    return fit(['', `${p.name}\n${p.exercises} exercise${p.exercises === 1 ? '' : 's'}`,
      '', `Swipe: change\n${p.position} of ${p.total}`, `${gymLine}\nRest day`, hint]);
  }
  const s = snapshot.selection;
  if (!s || extra.empty) return fit(['', 'No workouts saved\nAdd one on the phone', '', '', `${gymLine}\nRest day`, hint]);
  // As in 0.2.1, an ended timer stays on screen as DONE (the cue to start the next set) until the next set.
  const timers = snapshot.timers.map(timer => ({ timer, phase: timerPhase(timer, now) }));
  const first = timers[0];
  // The top centre shows only what is counting, so a glance tells "resting" from "go". With no timer it is
  // empty, except once the gym is finished: "GYM DONE" confirms the finish where the eye now looks.
  const primary = first
    ? [timerLine(first.timer, first.phase, now, first.timer.key === 'both' ? '' : `${first.timer.key} `),
      `End ${clock(first.phase.until!)}`].join('\n')
    : finished ? 'GYM DONE' : '';
  const exercise = `${s.name}\n${s.completed ? 'Done' : 'Set'} ${s.setNumber}/${s.setCount}${s.side ? ' ' + s.side : ''}`;
  // The set list; a snapshot saved before 1.1.1 has no sets, so it shows the selected set's values as 1.1.0 did.
  let list = setListLines(s);
  if (!list.length) {
    const v = s.logged, target = s.target;
    const pick = (a: number | null, b: number | null): number | null => a ?? (s.completed ? null : b);
    list = [setText({ reps: pick(v.reps, target.reps), seconds: pick(v.seconds, target.seconds), weight: pick(v.weight, target.weight), unit: v.unit ?? target.unit }, s.kind)];
  }
  const others = timers.slice(1).map(({ timer, phase }) => timerLine(timer, phase, now, `${timer.key} `));
  // 1.1.2: what a long press does is on the hint line, so these lines no longer say "Press: ...".
  const secondary = others.length ? others.join('\n')
    : extra.allDone ? 'All sets done' : s.next ? `Next\n${s.next}` : s.completed ? 'Last exercise' : '';
  return fit([primary, exercise, bottomAligned(list), secondary, `${gymLine}\n${s.workout}`, hint]);
}

/** What the loop hands the display writer: the panel texts, and whether the hint flashes (drawn brighter). */
export type Frame = { panels: string[]; flash: boolean };
export function encodeFrame(frame: Frame): string { return JSON.stringify({ panels: frame.panels, flash: frame.flash }); }
