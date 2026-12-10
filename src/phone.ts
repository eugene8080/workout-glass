// The phone page (the app's WebView): routines, starters, week plan, history, backup and settings, plus
// a mirror of the running workout with the same controls as the glasses. Mobile first at 390 px.
import type { App } from './app.ts';
import { append, el, field, type Child } from './dom.ts';
import {
  DOT, clockText, dateTimeText, dayText, loggedText, minutesText, number, plural, targetText,
} from './format.ts';
import {
  LIMITS, WEEKDAYS, WEEKDAY_SHORT, clone, newExercise, newId, validateRoutine, type Data, type Exercise, type Routine,
} from './model.ts';
import { estimateMinutes, exerciseKey, homeOrder, lastTime, plannedRoutine, weekProgress } from './plan.ts';
import { STARTERS, copyStarter } from './starters.ts';
import { parseRoutineText } from './parser.ts';
import { exportDocument, parseImport } from './storage.ts';
import { SOURCE_REPO, VERSION } from './version.ts';
import { doneSteps, firstOpenStep, restRemaining, stepInfo } from './workout.ts';
import { stepCount } from './plan.ts';

type Tab = 'today' | 'routines' | 'plan' | 'history' | 'settings';
const TABS: [Tab, string][] = [['today', 'Today'], ['routines', 'Routines'], ['plan', 'Plan'], ['history', 'History'], ['settings', 'Settings']];

interface Editor {
  draft: Routine;
  isNew: boolean;
  problems: string[];
  /** Assumptions made when reading pasted text, shown until the user saves. */
  notes?: string[];
}

export interface PhoneOptions {
  now: () => number;
  /** Shown in the header while the page runs without the Even app (browser preview). */
  mode: string;
}

export function mountPhone(root: HTMLElement, app: App, options: PhoneOptions): { tick(): void } {
  const { now } = options;
  const initial = location.hash.slice(1) as Tab;
  let tab: Tab = TABS.some(([t]) => t === initial) ? initial : 'today';
  let editor: Editor | null = null;
  let confirming: string | null = null;
  let historyLimit = 20;
  const openSessions = new Set<string>();
  let backupText = '';
  let backupStatus = '';
  let importText = '';
  let importProblems: string[] = [];
  let importCandidate: Data | null = null;
  let importStatus = '';
  let rawShown = false;
  let pasteText = '';
  let pasteProblems: string[] = [];
  /** A history edit saves in place; redrawing would drop the "Saved" note and the keyboard focus. */
  let quietChange = false;

  const header = el('header', { class: 'top' });
  const nav = el('nav', { class: 'tabs', 'aria-label': 'Sections' });
  const main = el('main', { id: 'content' });
  const footer = el('footer', { class: 'foot' },
    el('p', {}, `Workout Glass ${VERSION} ${DOT} Not medical advice. Check with a qualified professional before starting a new exercise programme.`),
    el('p', {}, `Source: ${SOURCE_REPO} ${DOT} MIT licence`));
  root.replaceChildren(header, nav, main, footer);

  function setTab(next: Tab): void {
    tab = next;
    confirming = null;
    history.replaceState(null, '', `#${next}`);
    render();
    window.scrollTo(0, 0);
  }

  function renderHeader(): void {
    const status = app.storageError ? el('p', { class: 'warn', role: 'status' }, `Saving failed: ${app.storageError}. Your last change may not be stored yet.`) : null;
    header.replaceChildren();
    append(header, [
      el('div', { class: 'brand' }, el('span', { class: 'logo', 'aria-hidden': 'true' }), el('h1', {}, 'Workout Glass')),
      options.mode ? el('p', { class: 'mode' }, options.mode) : null, status]);
    nav.replaceChildren(...TABS.map(([id, label]) => el('button', {
      type: 'button', class: id === tab ? 'tab active' : 'tab', 'aria-current': id === tab ? 'page' : null,
      'data-tab': id, onClick: () => setTab(id),
    }, label)));
  }

  function render(): void {
    renderHeader();
    const body: Child[] = [];
    if (app.dataLocked) body.push(unreadableCard());
    if (tab === 'today') body.push(...todayView());
    else if (tab === 'routines') body.push(...(editor ? editorView(editor) : routinesView()));
    else if (tab === 'plan') body.push(...planView());
    else if (tab === 'history') body.push(...historyView());
    else body.push(...settingsView());
    main.replaceChildren(...body.filter((c): c is Node => c instanceof Node));
  }

  function card(title: string, ...children: Child[]): HTMLElement {
    return el('section', { class: 'card' }, el('h2', {}, title), ...children);
  }

  function button(label: string, onClick: () => void, kind = '', attrs: Record<string, string> = {}): HTMLButtonElement {
    return el('button', { type: 'button', class: `btn ${kind}`.trim(), onClick, ...attrs }, label);
  }

  /** Two-step confirmation without browser dialogs (they can block the Even WebView). */
  function confirmable(key: string, label: string, question: string, confirmLabel: string, action: () => void, kind = 'danger'): HTMLElement {
    if (confirming !== key) return button(label, () => { confirming = key; render(); }, kind === 'danger' ? 'ghost' : '');
    return el('div', { class: 'confirm', role: 'group' }, el('p', {}, question),
      el('div', { class: 'row' },
        button(confirmLabel, () => { confirming = null; action(); render(); }, kind),
        button('Cancel', () => { confirming = null; render(); }, 'ghost')));
  }

  function guard(action: () => void): void {
    try { action(); }
    catch (error) { backupStatus = error instanceof Error ? error.message : String(error); }
  }

  // ---------------------------------------------------------------- Unreadable data

  function unreadableCard(): HTMLElement {
    return card('Saved data could not be read',
      el('p', {}, 'Nothing has been changed or deleted. Copy the saved text below to keep it, then restore a backup in Settings or start over.'),
      el('ul', { class: 'problems' }, ...app.loadProblems.slice(0, 6).map(p => el('li', {}, p))),
      rawShown ? el('textarea', { class: 'code', readonly: true, rows: 6, 'aria-label': 'Saved data', value: app.unreadableData ?? '' })
        : button('Show the saved text', () => { rawShown = true; render(); }, 'ghost'),
      confirmable('start-over', 'Start over with starter routines', 'This replaces the unreadable data on this phone. Did you copy it?', 'Start over',
        () => app.startOver(now())));
  }

  // ---------------------------------------------------------------- Today

  function weekCard(): HTMLElement {
    const week = weekProgress(app.data, now());
    const pips = el('div', { class: 'pips', 'aria-hidden': 'true' },
      ...Array.from({ length: Math.max(week.target, week.done) }, (_, i) => el('span', { class: i < week.done ? 'pip on' : 'pip' })));
    return card('This week',
      el('p', { class: 'big' }, `${week.done} of ${week.target} workouts`), pips,
      el('p', { class: 'muted' }, week.streak ? `Streak: ${plural(week.streak, 'week')} on target` : 'Meet the weekly target to start a streak.'));
  }

  function workoutCard(): HTMLElement {
    const active = app.active;
    if (app.view.kind === 'finish' && !active) {
      const s = app.view.summary;
      return card('Workout saved',
        el('p', { class: 'big' }, s.routineName),
        el('p', {}, `${plural(s.sets, 'set')} ${DOT} ${minutesText(s.durationMs)} ${DOT} this week ${s.weekDone} of ${s.weekTarget}`),
        el('div', { class: 'row' }, button('Done', () => app.home(now()), 'primary')));
    }
    if (!active) {
      const order = homeOrder(app.data, now());
      if (!order.length) {
        return card('Start a workout', el('p', {}, 'You have no routines yet.'),
          button('Add a routine', () => setTab('routines'), 'primary'));
      }
      const planned = plannedRoutine(app.data, now());
      const select = el('select', { id: 'start-routine', 'aria-label': 'Routine' },
        ...order.map(r => el('option', { value: r.id }, `${r.name}${planned?.id === r.id ? ' (today)' : ''}`)));
      const summary = el('p', { class: 'muted' });
      const describe = (): void => {
        const routine = order.find(r => r.id === select.value) ?? order[0];
        summary.textContent = `${plural(routine.exercises.length, 'exercise')} ${DOT} about ${estimateMinutes(routine)} min`;
      };
      select.addEventListener('change', describe);
      describe();
      return card('Start a workout',
        el('p', {}, planned ? `Today: ${planned.name}` : 'Nothing planned today. Pick any routine.'),
        field('Routine', select), summary,
        el('div', { class: 'row' }, button('Start workout', () => {
          const routine = order.find(r => r.id === select.value);
          if (routine) app.start(routine, now());
        }, 'primary', { id: 'start-workout' })),
        el('p', { class: 'hint' }, 'Or start on the glasses: open Workout Glass and press.'));
    }
    const exercise = active.routine.exercises[active.position.exercise];
    const info = stepInfo(active.routine, active.position);
    const total = active.routine.exercises.reduce((sum, e) => sum + stepCount(e), 0);
    const rows: Child[] = [
      el('p', { class: 'muted' }, `${active.routine.name} ${DOT} started ${dateTimeText(active.startedAt).split(', ')[1]} ${DOT} ${active.logged.length} of ${total} sets done`),
    ];
    if (active.phase === 'rest') {
      rows.push(el('p', { class: 'label' }, 'Rest'),
        el('p', { class: 'clock', id: 'rest-clock', 'aria-live': 'off' }, clockText(restRemaining(active, now()))),
        el('p', {}, `Next: ${exercise.name}, set ${info.set} of ${exercise.sets} ${DOT} ${targetText(exercise, info.side)}`),
        el('div', { class: 'row' }, button('Skip rest', () => app.skipRest(now()), 'primary', { id: 'skip-rest' })));
    } else {
      const allDone = firstOpenStep(active, active.position.exercise) === null;
      const cue = active.cue === 'go' ? 'GO' : active.cue === 'switch' ? 'Switch side' : '';
      rows.push(el('p', { class: 'label' }, `Exercise ${active.position.exercise + 1} of ${active.routine.exercises.length}${cue ? ` ${DOT} ${cue}` : ''}`),
        el('p', { class: 'big' }, exercise.name),
        allDone ? el('p', {}, `All ${doneSteps(active, active.position.exercise)} sets done.`)
          : el('p', {}, `Set ${info.set} of ${exercise.sets} ${DOT} ${targetText(exercise, info.side)}`),
        el('div', { class: 'row' }, button(allDone ? 'Next exercise' : 'Set done', () => app.setDone(now()), 'primary', { id: 'set-done' })));
    }
    rows.push(el('div', { class: 'row' },
      button('Previous exercise', () => app.move(-1, now()), 'ghost'),
      button('Next exercise', () => app.move(1, now()), 'ghost')));
    rows.push(confirmable('end-workout', 'End workout', active.logged.length ? 'End now and save the sets done so far?' : 'End now? No sets are logged, so nothing is saved.',
      'End workout', () => app.end(now())));
    return card('Workout', ...rows);
  }

  function gesturesCard(): HTMLElement {
    const rows: [string, string][] = [
      ['Press', 'Start / set done / skip rest'],
      ['Swipe', 'Other routine / exercise'],
      ['Double press', 'Menu in a workout; exit on the home screen'],
      ['Long press', 'Log the reps you actually did'],
    ];
    return card('On the glasses', el('table', { class: 'gestures' },
      el('tbody', {}, ...rows.map(([g, a]) => el('tr', {}, el('th', { scope: 'row' }, g), el('td', {}, a))))));
  }

  function todayView(): Child[] {
    const items: Child[] = [];
    if (app.activeProblems.length) {
      items.push(card('A saved workout could not be resumed',
        el('p', {}, 'It was unreadable, so the glasses start from the home screen. Saved history is not affected.'),
        button('Dismiss', () => { app.activeProblems = []; render(); }, 'ghost')));
    }
    items.push(workoutCard(), weekCard(), gesturesCard());
    return items;
  }

  // ---------------------------------------------------------------- Routines

  function plannedDays(routineId: string): string {
    const days = app.data.plan.map((id, i) => id === routineId ? WEEKDAY_SHORT[i] : null).filter(Boolean);
    return days.length ? days.join(', ') : 'Not planned';
  }

  function uniqueName(name: string): string {
    const names = new Set(app.data.routines.map(r => r.name.toLowerCase()));
    if (!names.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) if (!names.has(`${name} (${i})`.toLowerCase())) return `${name} (${i})`;
  }

  function update(mutate: (data: Data) => Data): void {
    guard(() => app.setData(mutate(clone(app.data))));
  }

  function routinesView(): Child[] {
    const routines = app.data.routines;
    const list = routines.map((routine, index) => el('article', { class: 'routine', 'data-routine': routine.id },
      el('div', { class: 'routine-head' },
        el('h3', {}, routine.name),
        el('p', { class: 'muted' }, `${plural(routine.exercises.length, 'exercise')} ${DOT} about ${estimateMinutes(routine)} min ${DOT} ${plannedDays(routine.id)}`)),
      el('div', { class: 'row' },
        button('Edit', () => { editor = { draft: clone(routine), isNew: false, problems: [] }; render(); }, '', { 'aria-label': `Edit ${routine.name}` }),
        button('Up', () => update(d => { const [r] = d.routines.splice(index, 1); d.routines.splice(index - 1, 0, r); return d; }), 'ghost',
          index === 0 ? { disabled: 'true', 'aria-label': `Move ${routine.name} up` } : { 'aria-label': `Move ${routine.name} up` }),
        button('Down', () => update(d => { const [r] = d.routines.splice(index, 1); d.routines.splice(index + 1, 0, r); return d; }), 'ghost',
          index === routines.length - 1 ? { disabled: 'true', 'aria-label': `Move ${routine.name} down` } : { 'aria-label': `Move ${routine.name} down` }),
        confirmable(`delete-${routine.id}`, 'Delete', `Delete "${routine.name}"? Its history stays.`, 'Delete routine',
          () => update(d => ({ ...d, routines: d.routines.filter(r => r.id !== routine.id), plan: d.plan.map(id => id === routine.id ? null : id) })))),
    ));
    const full = routines.length >= LIMITS.routines;
    return [
      card('Your routines',
        routines.length ? el('div', { class: 'list' }, ...list) : el('p', {}, 'No routines yet. Add one, or copy a starter below.'),
        el('div', { class: 'row' }, button('New routine', () => {
          editor = { draft: { id: newId('rt'), name: 'New routine', exercises: [newExercise(app.data.settings)] }, isNew: true, problems: [] };
          render();
        }, 'primary', full ? { disabled: 'true' } : {}))),
      card('Starters',
        el('p', { class: 'muted' }, 'Invented example routines. Add a copy, then change the exercises, loads and rest to suit you.'),
        el('div', { class: 'list' }, ...STARTERS.map(starter => el('article', { class: 'routine' },
          el('div', { class: 'routine-head' }, el('h3', {}, starter.name), el('p', { class: 'muted' }, starter.summary)),
          button('Add a copy', () => update(d => ({ ...d, routines: [...d.routines, copyStarter(starter, d.settings.unit, uniqueName(starter.name))] })),
            '', full ? { disabled: 'true' } : { 'aria-label': `Add a copy of ${starter.name}` }))))),
      pasteCard(full),
    ];
  }

  function pasteCard(full: boolean): HTMLElement {
    const area = el('textarea', { rows: 6, id: 'paste-text', 'aria-label': 'Routine text',
      placeholder: 'Upper body\nBench press: 3x8 @ 40kg, rest 2 min\nPull-ups: 3 sets of 6\nLunges: 3x10 each side @ 10kg\nPlank: 2 x 45 seconds', value: pasteText });
    area.addEventListener('input', () => { pasteText = area.value; });
    return card('Paste a routine',
      el('p', { class: 'muted' }, 'One exercise per line: name, then sets x reps or seconds, an optional @ weight, "each side" and "rest 90s". A first line without sets becomes the name.'),
      area,
      el('div', { class: 'row' }, button('Read routine', () => {
        const result = parseRoutineText(pasteText, app.data.settings);
        pasteProblems = result.problems;
        if (result.routine) {
          result.routine.name = uniqueName(result.routine.name);
          editor = { draft: result.routine, isNew: true, problems: [], notes: result.warnings };
          pasteText = '';
          window.scrollTo(0, 0);
        }
        render();
      }, '', full ? { disabled: 'true', id: 'read-paste' } : { id: 'read-paste' })),
      pasteProblems.length ? el('ul', { class: 'problems', role: 'alert' }, ...pasteProblems.map(p => el('li', {}, p))) : null);
  }

  function numberInput(value: number | null, attrs: Record<string, string | number>, onValue: (v: number | null) => void): HTMLInputElement {
    const input = el('input', { type: 'number', inputmode: 'decimal', value: value === null ? '' : String(value), ...attrs });
    input.addEventListener('input', () => onValue(input.value.trim() === '' ? null : Number(input.value)));
    return input;
  }

  function exerciseEditor(state: Editor, exercise: Exercise, index: number): HTMLElement {
    const count = state.draft.exercises.length;
    const set = <K extends keyof Exercise>(key: K, value: Exercise[K]): void => { exercise[key] = value; };
    const name = el('input', { type: 'text', value: exercise.name, maxlength: LIMITS.nameLength, autocomplete: 'off' });
    name.addEventListener('input', () => set('name', name.value));
    const modeSelect = el('select', {}, el('option', { value: 'reps' }, 'Reps'), el('option', { value: 'seconds' }, 'Seconds (timed hold)'));
    modeSelect.value = exercise.mode;
    modeSelect.addEventListener('change', () => { set('mode', modeSelect.value === 'seconds' ? 'seconds' : 'reps'); set('target', modeSelect.value === 'seconds' ? 30 : 10); render(); });
    const unitSelect = el('select', { 'aria-label': 'Unit' }, el('option', { value: 'kg' }, 'kg'), el('option', { value: 'lb' }, 'lb'));
    unitSelect.value = exercise.unit;
    unitSelect.addEventListener('change', () => set('unit', unitSelect.value === 'lb' ? 'lb' : 'kg'));
    const bodyweight = el('input', { type: 'checkbox', checked: exercise.weight === null });
    bodyweight.addEventListener('change', () => { set('weight', bodyweight.checked ? null : 0); render(); });
    const eachSide = el('input', { type: 'checkbox', checked: exercise.eachSide });
    eachSide.addEventListener('change', () => set('eachSide', eachSide.checked));
    const integer = (v: number | null): number => (v === null || !Number.isFinite(v) ? Number.NaN : v);
    return el('fieldset', { class: 'exercise' },
      el('legend', {}, `Exercise ${index + 1}`),
      field('Name', name),
      el('div', { class: 'grid2' },
        field('Sets', numberInput(exercise.sets, { min: 1, max: LIMITS.sets, step: 1, inputmode: 'numeric' }, v => set('sets', integer(v)))),
        field('Type', modeSelect)),
      el('div', { class: 'grid2' },
        field(exercise.mode === 'reps' ? 'Reps' : 'Seconds', numberInput(exercise.target, { min: 1, step: 1, inputmode: 'numeric' }, v => set('target', integer(v)))),
        field('Rest (s)', numberInput(exercise.rest, { min: 0, max: LIMITS.rest, step: 5, inputmode: 'numeric' }, v => set('rest', integer(v))))),
      el('label', { class: 'check' }, bodyweight, 'Bodyweight (no load)'),
      exercise.weight === null ? null : el('div', { class: 'grid2' },
        field('Weight', numberInput(exercise.weight, { min: 0, max: LIMITS.weight, step: 0.25 }, v => set('weight', v === null ? 0 : v))),
        field('Unit', unitSelect)),
      el('label', { class: 'check' }, eachSide, 'Each side (left and right sets alternate)'),
      el('div', { class: 'row' },
        button('Up', () => { state.draft.exercises.splice(index - 1, 0, ...state.draft.exercises.splice(index, 1)); render(); }, 'ghost', index === 0 ? { disabled: 'true' } : {}),
        button('Down', () => { state.draft.exercises.splice(index + 1, 0, ...state.draft.exercises.splice(index, 1)); render(); }, 'ghost', index === count - 1 ? { disabled: 'true' } : {}),
        button('Remove', () => { state.draft.exercises.splice(index, 1); render(); }, 'ghost', count === 1 ? { disabled: 'true' } : {})));
  }

  function editorView(state: Editor): Child[] {
    const name = el('input', { type: 'text', value: state.draft.name, maxlength: LIMITS.nameLength, id: 'routine-name', autocomplete: 'off' });
    name.addEventListener('input', () => { state.draft.name = name.value; });
    const save = (): void => {
      const problems: string[] = [];
      const routine = validateRoutine(JSON.parse(JSON.stringify(state.draft)), 'routine', problems);
      state.problems = problems.map(p => p.replace(/^routine\.exercises\[(\d+)\]\./, (_, i) => `Exercise ${Number(i) + 1}: `).replace(/^routine\./, ''));
      if (problems.length) { render(); return; }
      update(d => {
        const at = d.routines.findIndex(r => r.id === routine.id);
        if (at >= 0) d.routines[at] = routine;
        else d.routines.push(routine);
        return d;
      });
      editor = null;
      render();
    };
    return [card(state.isNew ? 'New routine' : 'Edit routine',
      state.notes?.length ? el('div', { class: 'warn' }, el('p', {}, 'Read from your text. Check these before saving:'), el('ul', {}, ...state.notes.slice(0, 8).map(p => el('li', {}, p)))) : null,
      field('Routine name', name),
      ...state.draft.exercises.map((exercise, i) => exerciseEditor(state, exercise, i)),
      el('div', { class: 'row' }, button('Add exercise', () => { state.draft.exercises.push(newExercise(app.data.settings)); render(); }, '',
        state.draft.exercises.length >= LIMITS.exercises ? { disabled: 'true' } : {})),
      state.problems.length ? el('ul', { class: 'problems', role: 'alert' }, ...state.problems.slice(0, 8).map(p => el('li', {}, p))) : null,
      el('div', { class: 'row sticky' },
        button('Save routine', save, 'primary', { id: 'save-routine' }),
        button('Cancel', () => { editor = null; render(); }, 'ghost')))];
  }

  // ---------------------------------------------------------------- Plan

  function planView(): Child[] {
    const rows = WEEKDAYS.map((day, i) => {
      const select = el('select', { 'aria-label': day, 'data-day': i },
        el('option', { value: '' }, 'Rest day'), ...app.data.routines.map(r => el('option', { value: r.id }, r.name)));
      select.value = app.data.plan[i] ?? '';
      select.addEventListener('change', () => update(d => { d.plan[i] = select.value || null; return d; }));
      return field(day, select);
    });
    return [card('Week plan',
      el('p', { class: 'muted' }, 'Pick a routine for each day. On that day the glasses home screen shows "Today: <routine>" first.'),
      ...rows)];
  }

  // ---------------------------------------------------------------- History

  function lastTimeCard(): HTMLElement {
    const names = new Map<string, string>();
    for (const routine of app.data.routines) for (const e of routine.exercises) if (!names.has(exerciseKey(e.name))) names.set(exerciseKey(e.name), e.name);
    const rows = [...names.values()].map(name => {
      const last = lastTime(app.data.history, name);
      return el('li', {}, el('strong', {}, name), el('span', { class: 'muted' },
        last ? ` ${DOT} ${dayText(last.at)}: ${last.sets.map(s => loggedText(s)).join(', ')}` : ` ${DOT} not done yet`));
    });
    return card('Last time', rows.length ? el('ul', { class: 'last' }, ...rows) : el('p', {}, 'No exercises yet.'));
  }

  function setEditor(sessionId: string, index: number): HTMLElement {
    const session = app.data.history.find(s => s.id === sessionId)!;
    const set = session.sets[index];
    const status = el('span', { class: 'saved', 'aria-live': 'polite' });
    const commit = (patch: { reps?: number; seconds?: number; weight?: number | null }, input: HTMLInputElement): void => {
      const value = Object.values(patch)[0];
      const max = 'weight' in patch ? LIMITS.weight : 'seconds' in patch ? LIMITS.seconds : LIMITS.reps;
      const ok = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max &&
        ('weight' in patch ? Math.round(value * 4) === value * 4 : Number.isInteger(value));
      if (!ok) { input.setAttribute('aria-invalid', 'true'); status.textContent = 'Not saved: check the number'; return; }
      input.removeAttribute('aria-invalid');
      quietChange = true;
      guard(() => app.editLoggedSet(sessionId, index, patch));
      quietChange = false;
      status.textContent = 'Saved';
    };
    const amount = set.mode === 'reps' ? set.reps : set.seconds;
    const amountInput = el('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, value: String(amount ?? 0),
      'aria-label': `${set.exercise} set ${set.set}${set.side ? ' ' + set.side : ''} ${set.mode === 'reps' ? 'reps' : 'seconds'}` });
    amountInput.addEventListener('change', () => commit(set.mode === 'reps' ? { reps: Number(amountInput.value) } : { seconds: Number(amountInput.value) }, amountInput));
    let weightInput: HTMLInputElement | null = null;
    if (set.weight !== null) {
      const w = el('input', { type: 'number', inputmode: 'decimal', min: 0, step: 0.25, value: number(set.weight),
        'aria-label': `${set.exercise} set ${set.set}${set.side ? ' ' + set.side : ''} weight` });
      w.addEventListener('change', () => commit({ weight: Number(w.value) }, w));
      weightInput = w;
    }
    return el('div', { class: 'set-row' },
      el('span', { class: 'set-name' }, `${set.exercise} ${DOT} ${set.side ? `${set.side} ` : ''}set ${set.set}`),
      el('span', { class: 'set-inputs' },
        amountInput, el('span', { class: 'unit' }, set.mode === 'reps' ? 'reps' : 's'),
        weightInput, weightInput ? el('span', { class: 'unit' }, set.unit) : el('span', { class: 'unit' }, 'bodyweight')),
      status);
  }

  function historyView(): Child[] {
    const sessions = [...app.data.history].sort((a, b) => b.startedAt - a.startedAt);
    const shown = sessions.slice(0, historyLimit);
    const items = shown.map(session => {
      const details = el('details', { class: 'session', 'data-session': session.id },
        el('summary', {}, el('strong', {}, session.routineName), el('span', { class: 'muted' },
          ` ${DOT} ${dateTimeText(session.startedAt)} ${DOT} ${minutesText(session.finishedAt - session.startedAt)} ${DOT} ${plural(session.sets.length, 'set')}`)),
        el('div', { class: 'sets' }, ...session.sets.map((_, i) => setEditor(session.id, i))),
        confirmable(`delete-session-${session.id}`, 'Delete session', 'Delete this session from history?', 'Delete session', () => {
          guard(() => app.deleteSession(session.id));
          openSessions.delete(session.id);
        }));
      details.open = openSessions.has(session.id);
      details.addEventListener('toggle', () => { if (details.open) openSessions.add(session.id); else openSessions.delete(session.id); });
      return details;
    });
    return [weekCard(), lastTimeCard(), card('Sessions',
      sessions.length ? el('div', { class: 'list' }, ...items) : el('p', {}, 'No sessions yet. Finished workouts appear here.'),
      sessions.length > historyLimit ? button(`Show more (${sessions.length - historyLimit} older)`, () => { historyLimit += 20; render(); }, 'ghost') : null,
      sessions.length ? el('p', { class: 'hint' }, 'Open a session to correct the reps or weight of a set. Changes save straight away.') : null)];
  }

  // ---------------------------------------------------------------- Settings and backup

  async function copyText(textValue: string, area: HTMLTextAreaElement | null): Promise<boolean> {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(textValue); return true; }
    } catch { /* WebViews may refuse the async clipboard; fall back below. */ }
    if (!area) return false;
    area.focus();
    area.select();
    try { return document.execCommand('copy'); } catch { return false; }
  }

  function settingsView(): Child[] {
    const s = app.data.settings;
    const unit = el('select', { id: 'default-unit' }, el('option', { value: 'kg' }, 'kg'), el('option', { value: 'lb' }, 'lb'));
    unit.value = s.unit;
    unit.addEventListener('change', () => update(d => ({ ...d, settings: { ...d.settings, unit: unit.value === 'lb' ? 'lb' : 'kg' } })));
    const settingNumber = (id: string, value: number, min: number, max: number, step: number, key: 'rest' | 'weeklyTarget'): HTMLInputElement => {
      const input = el('input', { id, type: 'number', inputmode: 'numeric', min, max, step, value: String(value) });
      input.addEventListener('change', () => {
        const v = Number(input.value);
        if (!Number.isInteger(v) || v < min || v > max) { input.setAttribute('aria-invalid', 'true'); return; }
        input.removeAttribute('aria-invalid');
        update(d => ({ ...d, settings: { ...d.settings, [key]: v } }));
      });
      return input;
    };
    const output = backupText ? el('textarea', { class: 'code', readonly: true, rows: 6, id: 'backup-output', 'aria-label': 'Backup JSON', value: backupText }) : null;
    const makeBackup = (): string => { backupText = exportDocument(app.data, now(), VERSION); return backupText; };
    const fileInput = el('input', { type: 'file', accept: 'application/json,.json,text/plain', id: 'import-file' });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > 5_000_000) { importProblems = ['The file is larger than 5 MB']; importCandidate = null; render(); return; }
      void file.text().then(textValue => { importText = textValue; check(); });
    });
    const importArea = el('textarea', { class: 'code', rows: 5, id: 'import-text', placeholder: 'Paste a Workout Glass backup here', 'aria-label': 'Backup to import', value: importText });
    importArea.addEventListener('input', () => { importText = importArea.value; });
    function check(): void {
      importStatus = '';
      const result = parseImport(importText);
      if (result.ok) { importCandidate = result.data; importProblems = []; }
      else { importCandidate = null; importProblems = result.problems; }
      render();
    }
    const candidate = importCandidate;
    return [
      card('Defaults',
        el('div', { class: 'grid2' }, field('Weight unit', unit), field('Rest (s)', settingNumber('default-rest', s.rest, 0, LIMITS.rest, 5, 'rest'))),
        field('Weekly target (workouts)', settingNumber('weekly-target', s.weeklyTarget, 1, LIMITS.weeklyTarget, 1, 'weeklyTarget')),
        el('p', { class: 'hint' }, 'Unit and rest apply to new exercises. Existing exercises keep their own values.')),
      card('Backup',
        el('p', { class: 'muted' }, 'Your routines and history live only on this phone. Export a backup before you uninstall the app or change phones.'),
        el('div', { class: 'row' },
          button('Copy backup', () => {
            const textValue = makeBackup();
            render();
            void copyText(textValue, document.getElementById('backup-output') as HTMLTextAreaElement | null).then(ok => {
              backupStatus = ok ? 'Backup copied.' : 'Select the text below and copy it.';
              render();
            });
          }, 'primary', { id: 'copy-backup' }),
          button('Download file', () => {
            const textValue = makeBackup();
            const url = URL.createObjectURL(new Blob([textValue], { type: 'application/json' }));
            const link = el('a', { href: url, download: `workout-glass-backup-${new Date(now()).toISOString().slice(0, 10)}.json` });
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            backupStatus = 'If no file appears, use Copy backup instead.';
            render();
          }, '', { id: 'download-backup' })),
        backupStatus ? el('p', { class: 'status', role: 'status' }, backupStatus) : null,
        output),
      card('Restore a backup',
        el('p', { class: 'muted' }, 'Restoring replaces all routines, the plan, settings and history on this phone. The backup is checked first; nothing changes if it has a problem.'),
        field('Backup file', fileInput),
        field('Or paste it', importArea),
        el('div', { class: 'row' }, button('Check backup', check, '', { id: 'check-import' })),
        importProblems.length ? el('div', { class: 'problems', role: 'alert' }, el('p', {}, 'This backup cannot be used. Nothing was changed.'),
          el('ul', {}, ...importProblems.slice(0, 8).map(p => el('li', {}, p))),
          importProblems.length > 8 ? el('p', {}, `and ${importProblems.length - 8} more`) : null) : null,
        candidate ? el('div', { class: 'confirm' },
          el('p', {}, `Backup OK: ${plural(candidate.routines.length, 'routine')}, ${plural(candidate.history.length, 'session')}.`),
          app.active ? el('p', { class: 'warn' }, 'End the current workout before restoring.') : null,
          el('div', { class: 'row' },
            button('Replace my data', () => {
              try {
                app.replaceData(candidate, now());
                importCandidate = null; importText = ''; importStatus = 'Backup restored.';
              } catch (error) { importStatus = error instanceof Error ? error.message : String(error); }
              render();
            }, 'danger', app.active ? { disabled: 'true', id: 'confirm-import' } : { id: 'confirm-import' }),
            button('Cancel', () => { importCandidate = null; render(); }, 'ghost'))) : null,
        importStatus ? el('p', { class: 'status', role: 'status' }, importStatus) : null),
      card('Privacy',
        el('p', {}, 'Workout Glass has no account, no server and no network permission. Your data stays in the Even app\'s storage on this phone. Export and import happen only when you use the buttons above. Uninstalling the app deletes its data.')),
    ];
  }

  app.subscribe(change => {
    // The routine editor holds a draft: do not redraw it under the user's fingers.
    if (tab === 'routines' && editor && change !== 'storage') return;
    if (quietChange && change === 'data') return;
    render();
  });
  render();

  return {
    tick(): void {
      const clock = document.getElementById('rest-clock');
      if (clock && app.active?.phase === 'rest') clock.textContent = clockText(restRemaining(app.active, now()));
    },
  };
}
