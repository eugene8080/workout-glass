// Builds what the glasses show, as plain data: the page layout plus the final text for every container
// and, on the rest screen, the countdown bitmap. Pure, so tests can check every screen without a device.
import { renderDigits } from './digits.ts';
import { DOT, clockText, dayText, minutesText, plural, targetText, loggedText } from './format.ts';
import { REST_PAGE, STANDARD_PAGE, fitSlot, type PageSpec } from './layout.ts';
import type { Data, Session } from './model.ts';
import { doneToday, estimateMinutes, homeOrder, lastSetFor, lastTime, plannedRoutine, weekProgress, type LastTime } from './plan.ts';
import { doneSteps, firstOpenStep, restRemaining, stepInfo, type Active } from './workout.ts';
import { stepCount } from './plan.ts';

export interface FinishSummary {
  routineName: string;
  sets: number;
  durationMs: number;
  weekDone: number;
  weekTarget: number;
  streak: number;
  at: number;
}

export type GlassView =
  | { kind: 'home'; index: number }
  | { kind: 'workout' }
  | { kind: 'menu'; index: number }
  | { kind: 'adjust'; value: number }
  | { kind: 'finish'; summary: FinishSummary }
  | { kind: 'message'; title: string; lines: string[] };

export const MENU_ITEMS = ['Resume', 'End workout', 'Close app'] as const;

export interface FrameImage {
  /** Changes whenever the pixels change; the writer skips an upload when the key is unchanged. */
  key: string;
  pixels: () => Uint8Array;
}

export interface Frame {
  page: PageSpec;
  /** Final container contents, in the order of page.texts. */
  texts: string[];
  image: FrameImage | null;
}

export interface ScreenInput {
  data: Data;
  active: Active | null;
  view: GlassView;
  now: number;
  /** False after repeated image failures: the rest countdown then falls back to text. */
  bigDigits: boolean;
}

function frame(page: PageSpec, head: string, status: string, body: string[], hint: string, image: FrameImage | null = null): Frame {
  const [h, s, b, f] = page.texts;
  return { page, texts: [fitSlot(h, [head]), fitSlot(s, [status]), fitSlot(b, body), fitSlot(f, [hint])], image };
}

// "Last time" scans history; cache per history array so the once-a-second redraw stays cheap.
const lastCache = new WeakMap<readonly Session[], Map<string, LastTime | null>>();
function cachedLast(history: readonly Session[], name: string): LastTime | null {
  let byName = lastCache.get(history);
  if (!byName) { byName = new Map(); lastCache.set(history, byName); }
  if (!byName.has(name)) byName.set(name, lastTime(history, name));
  return byName.get(name) ?? null;
}

function homeFrame(data: Data, index: number, now: number): Frame {
  const week = weekProgress(data, now);
  const status = `Week ${week.done}/${week.target}`;
  const order = homeOrder(data, now);
  if (!order.length) {
    return frame(STANDARD_PAGE, 'WORKOUT GLASS', status,
      ['No routines yet.', 'Add one on your phone:', 'Even app > Workout Glass.'], 'Double press: exit');
  }
  const i = ((index % order.length) + order.length) % order.length;
  const routine = order[i];
  const planned = plannedRoutine(data, now);
  const isToday = planned?.id === routine.id;
  const summary = `${plural(routine.exercises.length, 'exercise')} ${DOT} about ${estimateMinutes(routine)} min`;
  const context = doneToday(data.history, routine.id, now) ? 'Done today. Press to go again.'
    : isToday ? '' : planned ? `Today's plan: ${planned.name}` : 'Nothing planned today';
  return frame(STANDARD_PAGE, 'WORKOUT GLASS', status,
    [isToday ? `Today: ${routine.name}` : routine.name, summary, context, '', `${order.length > 1 ? `${i + 1}/${order.length}  ` : ''}▶ Press to start`],
    order.length > 1 ? 'Swipe: other routine  ·  Double press: exit' : 'Double press: exit');
}

function workoutStatus(active: Active, now: number): string {
  return `Ex ${active.position.exercise + 1}/${active.routine.exercises.length} ${DOT} ${minutesText(now - active.startedAt)}`;
}

function nextExerciseName(active: Active): string {
  const total = active.routine.exercises.length;
  // The next exercise in order that still has open sets; "finish" when only this one is left.
  for (let offset = 1; offset < total; offset++) {
    const e = (active.position.exercise + offset) % total;
    if (firstOpenStep(active, e) !== null) return active.routine.exercises[e].name;
  }
  return 'finish';
}

function setFrame(data: Data, active: Active, now: number): Frame {
  const { position } = active;
  const exercise = active.routine.exercises[position.exercise];
  const info = stepInfo(active.routine, position);
  const status = workoutStatus(active, now);
  const allDone = firstOpenStep(active, position.exercise) === null;
  if (allDone) {
    return frame(STANDARD_PAGE, `Done ${DOT} ${doneSteps(active, position.exercise)}/${stepCount(exercise)} sets`, status,
      [exercise.name, 'All sets done.', '', '', `Next: ${nextExerciseName(active)}`],
      'Press: next  ·  Swipe: exercise  ·  Double: menu');
  }
  const setLabel = `Set ${info.set}/${exercise.sets}`;
  const head = active.cue === 'go' ? `GO ${DOT} ${setLabel}` : active.cue === 'switch' ? `Switch side ${DOT} ${setLabel}` : setLabel;
  const last = lastSetFor(cachedLast(data.history, exercise.name), info.set, info.side);
  return frame(STANDARD_PAGE, head, status,
    [exercise.name, targetText(exercise, info.side), last ? `Last: ${loggedText(last)}` : 'Last: none yet', '', `Next: ${nextExerciseName(active)}`],
    'Press: set done  ·  Swipe: exercise  ·  Double: menu');
}

function upcomingLines(active: Active): string[] {
  const exercise = active.routine.exercises[active.position.exercise];
  const info = stepInfo(active.routine, active.position);
  return [`Next: ${exercise.name}`, `Set ${info.set}/${exercise.sets} ${DOT} ${targetText(exercise, info.side)}`];
}

function restFrame(active: Active, now: number, bigDigits: boolean): Frame {
  const remaining = restRemaining(active, now);
  const clock = clockText(remaining);
  const status = workoutStatus(active, now);
  const hint = 'Press: skip rest  ·  Swipe: change next  ·  Double: menu';
  if (!bigDigits) return frame(STANDARD_PAGE, 'REST', status, [`Rest ${clock}`, '', ...upcomingLines(active)], hint);
  const { width, height } = REST_PAGE.image!.rect;
  return frame(REST_PAGE, 'REST', status, upcomingLines(active), hint,
    { key: `rest:${clock}`, pixels: () => renderDigits(clock, width, height) });
}

function menuFrame(active: Active | null, index: number, now: number): Frame {
  // '>' is 10 px and a space 5 px in the firmware font, so two spaces keep the items aligned.
  const lines = MENU_ITEMS.map((item, i) => `${i === index ? '>' : '  '} ${item}`);
  const note = active?.phase === 'rest' ? 'The rest timer keeps running.' : 'Your sets so far are saved.';
  return frame(STANDARD_PAGE, 'MENU', active ? workoutStatus(active, now) : '', [...lines, '', note],
    'Swipe: move  ·  Press: select  ·  Double: back');
}

function adjustFrame(active: Active, value: number, now: number): Frame {
  const exercise = active.routine.exercises[active.position.exercise];
  const info = stepInfo(active.routine, active.position);
  const what = exercise.mode === 'reps' ? 'Reps done' : 'Seconds held';
  return frame(STANDARD_PAGE, `Log actual ${DOT} Set ${info.set}/${exercise.sets}`, workoutStatus(active, now),
    [exercise.name, `${what}: ${value}`, `Target: ${targetText(exercise, info.side)}`],
    `Swipe: ${exercise.mode === 'reps' ? '-1 / +1' : '-5 / +5 s'}  ·  Press: log  ·  Double: cancel`);
}

function finishFrame(summary: FinishSummary): Frame {
  const streak = summary.streak > 0 ? `Streak: ${plural(summary.streak, 'week')} on target` : '';
  return frame(STANDARD_PAGE, 'WORKOUT DONE', dayText(summary.at),
    [summary.routineName, `${plural(summary.sets, 'set')} ${DOT} ${minutesText(summary.durationMs)}`,
      `This week: ${summary.weekDone} of ${summary.weekTarget}`, streak, 'Saved in History on your phone.'],
    'Press: home  ·  Double press: exit');
}

export function buildFrame(input: ScreenInput): Frame {
  const { data, active, view, now } = input;
  switch (view.kind) {
    case 'message':
      return frame(STANDARD_PAGE, view.title, '', view.lines, 'Double press: exit');
    case 'finish':
      return finishFrame(view.summary);
    case 'home':
      return homeFrame(data, view.index, now);
    case 'menu':
      return menuFrame(active, view.index, now);
    case 'adjust':
      if (active) return adjustFrame(active, view.value, now);
      return homeFrame(data, 0, now);
    case 'workout':
      if (!active) return homeFrame(data, 0, now);
      return active.phase === 'rest' ? restFrame(active, now, input.bigDigits) : setFrame(data, active, now);
  }
}

/** Finish summary computed after the session is in history, so the week count includes it. */
export function finishSummary(data: Data, session: Session, now: number): FinishSummary {
  const week = weekProgress(data, now);
  return { routineName: session.routineName, sets: session.sets.length, durationMs: session.finishedAt - session.startedAt,
    weekDone: week.done, weekTarget: week.target, streak: week.streak, at: session.finishedAt };
}
