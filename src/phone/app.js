// The phone app: Week, day, exercise, Workouts, Progress and Settings pages, the rest timers, CSV export
// and backup, and the glasses controls.
//
// Ported from the author's own workout app (plain HTML/CSS/JS). The views, their markup and their
// behaviour are kept as they were; the port notes below mark each change. In short: one program instead of
// three sections; storage on the phone (src/storage/store.ts) instead of a server; the glasses
// display is drawn in this page instead of by a separate app reading a server; and the glasses gestures
// act through the same functions as the phone's buttons.
import { weekCalendar } from "./week-calendar.js";
import { parseProgram, parseWorkout, namedWorkoutReply, splitSections, joinSections, sectionHeader, plannedSets, describe, targetReps, DAYS, ALL_DAYS } from "./parser.js";
import { GlassPublisher } from "./glass-publisher.js";
import { glassControls, glassSettings } from "./glass-ui.js";
import { timerPhase, MAX_SETS } from "./glass-contract.js";
import { pictureSvg } from "./pictures.js";
import { defaultPhoto } from "./photos.js";
import { howTo } from "./howto.js";
import { aliasesFor } from "./exercise-aliases.js";
import { BARS, detectBar, presetWeight, hasBar, totalFor, platesFromTotal } from "./bar.js";
import { DEFAULT_PROGRAM_TEXT } from "./default-program.js";
import { renderProgress } from "./progress.js";
import { STYLES, loadAppearance, saveAppearance, loadAllStyleFonts, watchAppearance } from "./theme.js";
import { icon } from "./icons.js";
import { deviceGet, deviceSet } from "./device.js";
import { h, iso, parseISO, todayISO, sundayOf, dateForDay, fmtDate, fmtTime, sideName, prefs, savePrefs, formatSets, askConfirm, logUnit, ERASE_PHRASE, eraseConfirmed } from "./util.js";
import { parseBackup, backupDocument } from "../storage/store.ts";
import { workoutPanels } from "../glass/panels.ts";

let app = document.getElementById("app");
const nav = document.getElementById("nav");
let store;
let hasFormVideo;
let playFormVideo;
let program;
let glass;
let mountGymControls;
let beforeRoute;
let appVersion = "";

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), 2600);
}

async function copyText(text, area) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Even WebViews can restrict clipboard access. */ }
  if (!area) return false;
  area.focus();
  area.select();
  try { return document.execCommand("copy"); } catch { return false; }
}

// ---------- sessions ----------

const sessionKey = (date, dayId) => `${date}_${dayId}`;
const splitSessionId = (id) => [id.slice(0, 10), id.slice(11)];

// Port note: the original made a new empty session object on every call until the first save. The phone
// page and the glasses can now both start the same day's log, so an unsaved session is kept here and both
// get the same object; nothing is written until a set is ticked or a value changed, as before.
const unsaved = new Map();
function sessionFor(date, dayId) {
  const id = sessionKey(date, dayId);
  const saved = store.data.sessions[id];
  if (saved) return saved;
  if (!unsaved.has(id)) unsaved.set(id, { id, date, dayId, exercises: {} });
  return unsaved.get(id);
}

// Most recent earlier log of this exercise that has at least one finished set.
function previousLog(exId, current) {
  let best = null;
  for (const s of Object.values(store.data.sessions)) {
    if (s.id === current.id || s.date > current.date) continue;
    const log = s.exercises?.[exId];
    if (!log?.sets?.some((x) => x.done)) continue;
    if (!best || s.date > best.session.date || (s.date === best.session.date && (s.updatedAt ?? 0) > (best.session.updatedAt ?? 0))) best = { session: s, log };
  }
  return best;
}

function buildSets(ex, prev) {
  const seen = {};
  const planned = plannedSets(ex);
  return planned.map((side) => {
    const k = (seen[side] = (seen[side] ?? -1) + 1);
    const sameSide = prev ? prev.log.sets.filter((s) => (s.side ?? null) === side) : [];
    const p = sameSide[k] ?? sameSide[sameSide.length - 1] ?? prev?.log.sets[k] ?? null;
    // A different number of sets means the program's timing changed (2 min became 4 × 30 s),
    // so timed sets start from the program's time rather than last time's.
    const sameShape = sameSide.length === planned.filter((s) => s === side).length;
    const timedOrTick = ex.seconds || ex.checklist;
    return {
      side,
      weight: timedOrTick ? null : p?.weight ?? ex.defaultWeight ?? null,
      plates: timedOrTick ? null : p?.plates ?? null,
      fromDefault: !timedOrTick && p?.weight == null && ex.defaultWeight != null,
      reps: ex.seconds || ex.checklist ? null : p?.reps ?? targetReps(ex),
      seconds: ex.seconds ? (sameShape ? p?.seconds : null) ?? ex.seconds : null,
      done: false,
    };
  });
}

// A new log starts in the unit this exercise was last logged in, else the program's
// "@ 90lb", else the default unit from Settings.
// Exercises logged per side (single-leg work, "L 4x8, R 2x8", "each").
const perSide = (ex) => ex.layout === "each" || ex.layout === "sides";
// Logs saved before an exercise was treated as per side have sets with no side.
const unsided = (ex, log) => perSide(ex) && !ex.checklist && log.sets.length > 0 && log.sets.every((x) => !x.side);

// Port note: the original logged one exercise as a distance in cm; that special case is left out.
function exerciseLog(session, ex) {
  const existing = session.exercises[ex.id];
  const prev = previousLog(ex.id, session);
  const lifted = !ex.seconds && !ex.checklist;
  if (existing) {
    const untouched = !existing.sets.some((x) => x.done);
    if (untouched && unsided(ex, existing)) {
      // Nothing ticked yet, so lay the sets out again per side.
      const fresh = freshLog(ex, prev, lifted);
      existing.sets = fresh.sets;
      if (fresh.bar && !("bar" in existing)) existing.bar = fresh.bar;
    } else if (untouched && !perSide(ex) && existing.sets.some((x) => x.side)) {
      // The other way round: laid out per side, then the program made it a both-sides exercise.
      // Nothing is ticked, so lay it out again.
      existing.sets = freshLog(ex, prev, lifted).sets;
    }
    // Logs started before bars existed pick one up, as long as nothing is ticked yet.
    if (lifted && untouched && !("bar" in existing)) attachBar(existing, detectBar(ex.name), false);
    return existing;
  }
  return freshLog(ex, prev, lifted);
}

function freshLog(ex, prev, lifted) {
  const unit = prev ? logUnit(prev.log) : ex.defaultUnit || prefs.unit;
  const log = { name: ex.name, unit, sets: buildSets(ex, prev) };
  if (lifted) {
    if (prev?.log.bar) {
      log.bar = { ...prev.log.bar };
      for (const set of log.sets) {
        set.plates = set.plates ?? (set.fromDefault ? platesFromTotal(log, set.weight) : set.weight);
        set.weight = hasBar(log) ? totalFor(log, set.plates) : set.weight;
      }
    } else {
      attachBar(log, detectBar(ex.name), true);
    }
  }
  log.sets.forEach((x) => delete x.fromDefault);
  return log;
}

// Give a log a bar. The numbers already in the boxes become the plates, except a program's
// starting weight ("@ 150lb"), which is the full weight, so the bar is taken off it.
function attachBar(log, type, fromBuild) {
  if (!type) return;
  const unit = logUnit(log);
  log.bar = { type, weight: presetWeight(type, unit), perSide: false };
  for (const set of log.sets) {
    set.plates = fromBuild && set.fromDefault ? platesFromTotal(log, set.weight) : set.plates ?? set.weight ?? null;
    set.weight = totalFor(log, set.plates);
  }
}

// Saved on the phone straight away (the store queues the write to the Even app's storage).
function persist(session, ex, log) {
  if (ex && log) session.exercises[ex.id] = { ...log, name: ex.name, unit: logUnit(log) };
  session.updatedAt = Date.now();
  store.saveSession(session).then(() => unsaved.delete(session.id)).catch((err) => { console.error(err); toast("Couldn't save."); });
}

// What to do on a given date: the workout pasted or picked for that day, else the scheduled one.
const planCache = new Map();
const scheduledDay = (dayId) => program.days.find(day => day.id === dayId);
function planFor(dayId, date) {
  const day = scheduledDay(dayId);
  if (!day) return null;
  const custom = store.data.sessions[sessionKey(date, dayId)]?.plan;
  if (!custom?.text) return { ...day, custom: false };
  const key = `${custom.text}\u0000${store.data.programUpdatedAt}`;
  if (!planCache.has(key)) planCache.set(key, parseWorkout(custom.text, program));
  const parsed = planCache.get(key);
  return { ...day, focus: custom.name || parsed.name || "Custom workout", exercises: parsed.exercises, custom: true };
}

const todayDayId = () => DAYS[(new Date().getDay() + 6) % 7].id;

// ---------- timer bar (rest timer and timed holds) ----------

// A side owns its countdown: starting or stopping R must never cancel L.
const timers = new Map();
const glassChains = new Map();
function publishTimers() {
  glass?.change(s => { s.timers = s.gym && s.gym.finishedAt === null ? [...glassChains.values()] : []; });
}
let audio;

function beep() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t);
      o.stop(audio.currentTime + t + 0.2);
    });
  } catch {}
  buzz([200, 100, 200]);
}

function buzz(pattern) {
  try { navigator.vibrate?.(pattern); } catch {}
}

function startTimer(seconds, label, onDone, key = "both", options = {}) {
  stopTimer(key);
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
  const container = document.getElementById("timer");
  const bar = document.createElement("div");
  bar.className = "timer-row";
  bar.dataset.timer = key;
  bar.innerHTML = `<span class="timer-fill"></span><span class="timer-label"></span><span class="timer-time"></span><button class="timer-stop">Stop</button>`;
  bar.querySelector(".timer-stop").setAttribute("aria-label", `Stop ${label}`);
  bar.querySelector(".timer-stop").addEventListener("click", () => stopTimer(key));
  container.append(bar);
  container.hidden = false;
  const timer = { end: options.end ?? Date.now() + seconds * 1000, total: seconds, interval: null, bar };
  timers.set(key, timer);
  if (options.chain) glassChains.set(key, options.chain);
  publishTimers();
  bar.querySelector(".timer-label").textContent = label;
  const tick = () => {
    const left = Math.max(0, (timer.end - Date.now()) / 1000);
    bar.querySelector(".timer-time").textContent = fmtTime(Math.ceil(left));
    bar.querySelector(".timer-fill").style.transform = `scaleX(${1 - left / timer.total})`;
    if (left <= 0) {
      if (timers.get(key) !== timer) return;
      stopTimer(key, true);
      beep();
      onDone?.(timer.end);
    }
  };
  timer.interval = setInterval(tick, 250);
  tick();
}

// Isometric holds with a fixed rest between sets. Timed holds otherwise get no rest timer, and this
// rest runs whatever the "Rest timer after each set" setting says, because it is part of the protocol.
// Port note: the original's list held more holds; only the general wall-sit rule is kept.
const HOLD_REST = [[/wall[- ]?sit/i, 60]];

function holdRest(ex) {
  return HOLD_REST.find(([re]) => re.test(ex.name))?.[1] ?? 0;
}

/**
 * Seconds of rest after a set (1.1.8). A rest written in the workout ("Plank: 3x45s r30") always wins, for timed
 * sets too; "r0" means none. Without one: a wall sit rests 60 s, a set with reps gets the rest from Settings, and
 * a timed set gets none (the developer, testing planks: "no rest timer between sets was started").
 */
function restSeconds(ex) {
  if (Number.isInteger(ex.rest)) return ex.rest;
  return holdRest(ex) || (!ex.seconds && !ex.checklist ? prefs.rest : 0);
}

function stopTimer(key = "both", preserveChain = false) {
  const timer = timers.get(key);
  if (!preserveChain) { glassChains.delete(key); publishTimers(); }
  if (!timer) return;
  clearInterval(timer.interval);
  timer.bar.remove();
  timers.delete(key);
  document.getElementById("timer").hidden = timers.size === 0;
}

function stopAllTimers() {
  for (const key of new Set([...timers.keys(), ...glassChains.keys()])) stopTimer(key);
}

function startSetRest(ex, log, set, anchor = Date.now()) {
  const remaining = log.sets.some((s) => !s.done && s.side === set.side);
  const seconds = restSeconds(ex);
  if (remaining && seconds > 0 && anchor + seconds * 1000 > Date.now()) {
    const label = `Rest${set.side ? " · " + sideName[set.side] : ""}`;
    const end = anchor + seconds * 1000;
    startTimer(seconds, label, undefined, set.side || "both", { end,
      chain: { key: set.side || 'both', exerciseId: ex.id, name: ex.name.slice(0, 160), setNumber: log.sets.indexOf(set) + 1, holdUntil: null, restUntil: end } });
  }
}

// ---------- set actions shared by the exercise page and the glasses ----------
// Port note: in the original these lived inside the exercise page's click handler. They are the same
// steps, moved out so a long press on the glasses does exactly what the phone's tick and Start buttons do.

/** The tick button: done or not done; a tick fills empty reps with the target and starts the rest. */
function toggleSet(ctx, i) {
  const { session, ex, log } = ctx;
  const set = log.sets[i];
  // Manual completion/undo invalidates this side's hold callback and published future rest.
  if (session.date === todayISO()) stopTimer(set.side || 'both');
  set.done = !set.done;
  if (set.done && !ex.seconds && !ex.checklist && set.reps == null) set.reps = targetReps(ex);
  persist(session, ex, log);
  if (set.done && session.date === todayISO()) {
    buzz(30);
    // Port note: the first ticked set starts the gym clock if it is not running, so the glasses show the
    // rest timers without a separate Start gym press.
    if (glass.ensureStarted()) publishTimers();
    startSetRest(ex, log, set);
  }
  return set.done;
}

/** The ▶ Start button of a timed set: a countdown that ticks the set when it ends, then the rest. */
function startHold(ctx, i, onTicked = () => {}) {
  const { session, ex, log } = ctx;
  const set = log.sets[i];
  if (glass.ensureStarted()) publishTimers();
  const label = `${ex.name}${set.side ? " · " + sideName[set.side] : ""}`;
  const seconds = set.seconds || ex.seconds || 30, start = Date.now(), end = start + seconds * 1000;
  const rest = log.sets.some(s => s !== set && !s.done && s.side === set.side) ? restSeconds(ex) : 0;
  startTimer(seconds, label, (deadline) => {
    set.done = true;
    persist(session, ex, log);
    // The hold's own timer has just ended (and beeped); chain the rest before the next hold.
    startSetRest(ex, log, set, deadline);
    onTicked(set);
    afterSetChange(ctx);
  }, set.side || "both", { end, chain: { key: set.side || 'both', exerciseId: ex.id,
    name: ex.name.slice(0, 160), setNumber: i + 1, holdUntil: end, restUntil: rest ? end + rest * 1000 : null, holdFrom: start } });
}

// ---------- views ----------

function setTitle(text) { document.title = text ? `${text} · Workout Glass` : "Workout Glass"; }

// Dates with at least one ticked set, for the calendar's dots.
function loggedDates() {
  const out = new Set();
  for (const sess of Object.values(store.data.sessions)) {
    if (Object.values(sess.exercises ?? {}).some((l) => l.sets?.some((x) => x.done))) out.add(sess.date);
  }
  return out;
}

const addDays = (isoDate, n) => {
  const d = parseISO(isoDate);
  d.setDate(d.getDate() + n);
  return iso(d);
};

// A month grid (Sunday first). Tapping a date opens that day's page for that date.
function calendarHtml(monthStart, weekStart) {
  const today = todayISO();
  const logged = loggedDates();
  const first = parseISO(monthStart);
  const gridStart = sundayOf(first);
  const weekEnd = addDays(weekStart, 6);
  const cells = [];
  for (let k = 0; k < 42; k++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + k);
    if (k >= 35 && d.getMonth() !== first.getMonth()) break;
    const date = iso(d);
    const dayId = DAYS[(d.getDay() + 6) % 7].id;
    const cls = ["cal-day",
      d.getMonth() !== first.getMonth() ? "other" : "",
      date === today ? "today" : "",
      date >= weekStart && date <= weekEnd ? "in-week" : "",
      logged.has(date) ? "logged" : ""].filter(Boolean).join(" ");
    cells.push(`<a class="${cls}" href="#/day/${dayId}?date=${date}" aria-label="${h(fmtDate(date, { weekday: "long", day: "numeric", month: "long" }))}${logged.has(date) ? ", workout logged" : ""}">${d.getDate()}</a>`);
  }
  return `
    <div class="cal-head">
      <button class="btn btn-ghost btn-small btn-icon" data-cal="-1" aria-label="Previous month">${icon("chevron-left")}</button>
      <strong>${h(first.toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</strong>
      <button class="btn btn-ghost btn-small btn-icon" data-cal="1" aria-label="Next month">${icon("chevron-right")}</button>
    </div>
    <div class="cal-grid">
      ${["S", "M", "T", "W", "T", "F", "S"].map((l) => `<span class="cal-dow">${l}</span>`).join("")}
      ${cells.join("")}
    </div>
    <p class="small muted cal-note"><span class="cal-dot"></span> workout logged · tap a date to open or edit it</p>`;
}

let calendarOpen = false;

// Port note: the original Week page also had a phase label, a banner and daily check-ins; those are
// personal, non-gym features and are left out.
function viewHome(weekParam) {
  setTitle("");
  const ref = weekParam ? parseISO(weekParam) : new Date();
  const weekStart = iso(sundayOf(ref));
  const thisWeek = weekStart === iso(sundayOf(new Date()));
  const calendar = weekCalendar({ store, program, planFor, ref });
  let month = iso(new Date(ref.getFullYear(), ref.getMonth(), 1));
  app.innerHTML = `
    <header class="page-head">
      <h1>${thisWeek ? "This week" : "Week of " + h(fmtDate(weekStart, { day: "numeric", month: "long" }))}</h1>
      <p class="muted">${h(fmtDate(weekStart, { day: "numeric", month: "short" }))} – ${h(fmtDate(addDays(weekStart, 6), { day: "numeric", month: "short", year: "numeric" }))}</p>
      <div class="week-nav">
        <a class="btn btn-ghost btn-small btn-icon week-arrow" href="#/?week=${addDays(weekStart, -7)}" aria-label="Previous week">${icon("chevron-left")}</a>
        <button class="btn btn-ghost btn-small" data-action="calendar" aria-expanded="${calendarOpen}">
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Pick a date</button>
        ${thisWeek ? "" : `<a class="btn btn-ghost btn-small" href="#/">This week</a>`}
        <a class="btn btn-ghost btn-small btn-icon week-arrow" href="#/?week=${addDays(weekStart, 7)}" aria-label="Next week">${icon("chevron-right")}</a>
      </div>
    </header>
    <section class="calendar card" id="calendar"${calendarOpen ? "" : " hidden"}></section>
    ${calendar.html}`;
  calendar.bind(app);
  const cal = app.querySelector("#calendar");
  const drawCal = () => { cal.innerHTML = calendarHtml(month, weekStart); };
  drawCal();
  app.addEventListener("click", (e) => {
    if (e.target.closest('[data-action="calendar"]')) {
      calendarOpen = !calendarOpen;
      cal.hidden = !calendarOpen;
      e.target.closest("button").setAttribute("aria-expanded", calendarOpen);
      return;
    }
    const step = e.target.closest("[data-cal]")?.dataset.cal;
    if (step) {
      const d = parseISO(month);
      d.setMonth(d.getMonth() + Number(step));
      month = iso(d);
      drawCal();
    }
  });
}

// Unapplied text in a day's workout box, kept if you leave the page mid-edit (per device).
function readDraft(sessionId) {
  const drafts = deviceGet("planDrafts");
  return drafts && typeof drafts[sessionId] === "string" ? drafts[sessionId] : null;
}
function writeDraft(sessionId, value) {
  const drafts = { ...(deviceGet("planDrafts") || {}) };
  if (value == null) delete drafts[sessionId]; else drafts[sessionId] = String(value).slice(0, 20000);
  deviceSet("planDrafts", Object.keys(drafts).length ? drafts : null);
}

function workoutFormatHelp({ forDate = false } = {}) {
  return `<details class="workout-format">
    <summary>Workout format</summary>
    <p>Write one exercise per line. Use a colon before the sets or the duration.${forDate
      ? ' To name this day’s workout, start with <code>WORKOUT - Your workout name</code>.'
      : ''}</p>
    <pre>${forDate ? "WORKOUT - Lower body\n" : ""}Goblet squat: 3x10 @ 16kg r90
Couch stretch: 2x45s each</pre>
    <ul>
      <li><code>3x10</code> means three sets of ten. <code>@ 16kg</code> sets a starting weight.</li>
      <li><code>r90</code> sets 90 seconds of rest. <code>r0</code> skips rest.</li>
      <li><code>2x45s each</code> means two 45-second holds per side. Use <code>L 4x8, R 2x8</code> for different targets.</li>
      <li>Add a coaching cue after a comma in the exercise name, as in <code>Goblet squat, pause at the bottom: 3x10</code>.</li>
    </ul>
  </details>`;
}

function planCard(day, scheduled, boxText) {
  const status = day.custom ? "Changed for this day" : day.exercises.length ? "Scheduled" : "Rest day";
  const dayName = (id) => ALL_DAYS.find((d) => d.id === id)?.name;
  const options = program.workouts
    .map((w) => `<option value="${w.index}">${h(w.name)}${w.dayId ? ` · ${dayName(w.dayId)}` : ""}</option>`)
    .join("");
  return `<section class="plan-card" aria-label="Workout for this day">
    <div class="plan-head">
      <div>
        <p class="eyebrow">Workout for this day</p>
        <p class="plan-name">${h(day.focus || "Rest")}</p>
      </div>
      <span class="pill${day.custom ? " pill-custom" : ""}">${status}</span>
    </div>
    <label class="plan-field" for="plan-pick">Use a saved workout</label>
    <select id="plan-pick"><option value="">Choose a workout…</option>${options}</select>
    <label class="plan-field" for="plan-text">${day.custom ? "Edit this day's workout" : "Paste a workout for this day"}</label>
    <textarea id="plan-text" rows="${boxText ? Math.min(14, boxText.split("\n").length + 1) : 2}" spellcheck="false" placeholder="Paste a workout for this day, one exercise per line, e.g.&#10;Goblet squat: 3x10 @ 16kg&#10;Plank: 3x30s">${h(boxText)}</textarea>
    ${workoutFormatHelp({ forDate: true })}
    <div id="plan-preview" class="plan-preview" hidden></div>
    <div class="row" id="plan-actions" hidden>
      <button class="btn" data-action="plan-apply">${day.custom ? "Update workout" : "Use this workout"}</button>
      <button class="btn btn-ghost" data-action="plan-clear">Clear box</button>
    </div>
    ${day.custom ? `<button class="btn btn-ghost btn-small plan-reset" data-action="plan-reset">Back to ${h(scheduled.focus && scheduled.exercises.length ? scheduled.focus : "the scheduled day")}</button>` : ""}
  </section>`;
}

/** Set a saved workout (or pasted text) as one date's plan. Shared by the day page, Workouts and the glasses. */
function setDayPlan(session, { name, savedName, text }) {
  session.plan = { name: name || "Custom workout", text: text.trim(), updatedAt: Date.now() };
  if (savedName) session.plan.savedName = savedName;
  persist(session);
}

function viewDay(dayId, dateParam) {
  const scheduled = scheduledDay(dayId);
  if (!scheduled) return viewHome();
  const date = dateParam || dateForDay(dayId);
  const day = planFor(dayId, date);
  const session = sessionFor(date, dayId);
  // The box keeps the workout you pasted or picked for this day, so you can keep adding to it.
  const savedText = day.custom ? session.plan.text : "";
  const boxText = readDraft(session.id) ?? savedText;
  setTitle(day.name);
  const items = day.exercises.map((ex, i) => {
    const log = session.exercises[ex.id];
    const total = log ? log.sets.length : plannedSets(ex).length;
    const done = log ? log.sets.filter((s) => s.done).length : 0;
    return `<a class="ex-card${done && done >= total ? " is-done" : ""}" href="#/day/${dayId}/${i}?date=${date}">
      <span class="ex-thumb">${exerciseImage(ex, true)}</span>
      <span class="ex-text">
        <span class="ex-name">${h(ex.name)}</span>
        <span class="ex-rx">${h(describe(ex))}${typeof log?.pain === "number" ? ` · <span class="${log.pain > painLimit() ? "st-low" : ""}">Pain ${log.pain}/10</span>` : ""}</span>
      </span>
      <span class="ex-count${done ? " has-progress" : ""}">${done >= total && done ? "✓" : `${done}/${total}`}</span>
    </a>`;
  }).join("");
  app.innerHTML = `
    <a class="back" href="#/?week=${date}">${icon("arrow-left")}Week</a>
    <header class="page-head workout-page-head" data-workout-date="${h(date)}">
      <div class="workout-heading"><h1>${h(day.name)}</h1>
      <p class="muted">${h(day.focus)}</p>
      <label class="date-pick">Logging for <input type="date" value="${date}" data-action="date"></label></div>
    </header>
    ${planCard(day, scheduled, boxText)}
    ${day.exercises.length ? `<div class="ex-list">${items}</div>` : `<div class="rest-card"><p class="rest-big">Rest day</p><p class="muted">Recovery is part of the program. To train anyway, pick or paste a workout above.</p></div>`}`;
  app.querySelector('[data-action="date"]').addEventListener("change", (e) => {
    if (e.target.value) go(`#/day/${dayId}?date=${e.target.value}`);
  });

  const pick = app.querySelector("#plan-pick");
  const text = app.querySelector("#plan-text");
  const preview = app.querySelector("#plan-preview");
  const actions = app.querySelector("#plan-actions");
  // Only a workout picked from the saved list keeps its name; pasted text names itself (or not).
  let pickedName = day.custom ? session.plan.savedName || "" : "";
  const showPreview = () => {
    const has = text.value.trim().length > 0;
    preview.hidden = actions.hidden = !has;
    if (!has) return;
    const parsed = parseWorkout(text.value, program);
    const list = parsed.exercises.map((e) => `<li>${h(e.name)} <span class="muted">${h(describe(e))}</span></li>`).join("");
    preview.innerHTML = `${parsed.warnings.map((w) => `<p class="warn">⚠ ${h(w)}</p>`).join("")}
      ${parsed.exercises.length ? `<p class="small muted">${h(parsed.name || pickedName || "This workout")} · ${parsed.exercises.length} exercises</p><ul>${list}</ul>` : ""}`;
  };
  pick.addEventListener("change", () => {
    const w = program.workouts[Number(pick.value)];
    if (!w) return;
    pickedName = w.name;
    text.value = w.text;
    text.rows = 8;
    writeDraft(session.id, text.value);
    showPreview();
  });
  text.addEventListener("focus", () => { text.rows = Math.max(8, text.rows); });
  text.addEventListener("blur", () => { if (!text.value.trim()) text.rows = 2; });
  text.addEventListener("input", () => {
    writeDraft(session.id, text.value === savedText ? null : text.value);
    clearTimeout(showPreview.t);
    showPreview.t = setTimeout(showPreview, 200);
  });
  showPreview();

  app.addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "plan-apply") {
      const parsed = parseWorkout(text.value, program);
      if (!parsed.exercises.length) return toast("No exercises found. Put one exercise per line.");
      const updating = day.custom;
      setDayPlan(session, { name: parsed.name || pickedName, savedName: pickedName, text: text.value });
      writeDraft(session.id, null);
      toast(updating ? `${session.plan.name} updated` : `${session.plan.name} set for ${fmtDate(date)}`);
      glassFollowDay(dayId, date);
      route();
    } else if (action === "plan-clear") {
      text.value = "";
      pick.value = "";
      pickedName = "";
      text.rows = 2;
      writeDraft(session.id, null);
      showPreview();
    } else if (action === "plan-reset") {
      delete session.plan;
      persist(session);
      writeDraft(session.id, null);
      toast("Back to the scheduled workout");
      glassFollowDay(dayId, date);
      route();
    }
  });
}

function exerciseImage(ex, thumb = false) {
  const imageName = aliasesFor(ex.name)[0] || ex.name;
  const photo = defaultPhoto(imageName) || defaultPhoto(ex.name);
  if (photo) {
    if (thumb) return `<img src="${photo.start}" alt="" loading="lazy">`;
    // Start and end of the movement, fading from one to the other.
    return `<span class="photo-pair"><img src="${photo.start}" alt="${h(ex.name)}, start position"><img class="photo-end" src="${photo.end}" alt="" aria-hidden="true"></span>`;
  }
  return pictureSvg(imageName, { title: thumb ? "" : ex.name });
}

function youtubeId(url) {
  const m = String(url || "").match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/);
  return m?.[1] ?? null;
}

// The installed Even WebView may navigate away without a way back. Browser preview can open a normal tab.
function videoBlock(ex) {
  const id = youtubeId(store.data.media[ex.id]?.video);
  const label = id ? "Watch the form video on YouTube" : "Find a form video on YouTube";
  const url = id ? `https://www.youtube.com/watch?v=${id}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${ex.name} exercise form`)}`;

  const bundled = hasFormVideo?.(ex.name)
    ? `<button type="button" class="btn btn-video" data-action="form-video">▶ Play exercise video</button>` : "";
  const link = new URLSearchParams(location.search).get("browser") === "1"
    ? `<a class="btn btn-video" href="${h(url)}" target="_blank" rel="noopener noreferrer">▶ ${label}</a>`
    : `<button type="button" class="btn btn-video" data-action="video-link" data-url="${h(url)}">▶ ${label}</button>`;
  return bundled + link;
}

function showVideoLink(url) {
  const dialog = document.createElement("dialog");
  dialog.className = "modal-card video-link-dialog";
  dialog.setAttribute("aria-labelledby", "video-link-title");
  dialog.innerHTML = `<h2 id="video-link-title">YouTube form video</h2>
    <p>Copy the link and open it in your browser. Your workout stays open here.</p>
    <textarea rows="2" readonly aria-label="YouTube link">${h(url)}</textarea>
    <p class="small" role="status"></p>
    <form method="dialog" class="row">
      <button class="btn" type="button" data-command="copy">Copy link</button>
      <button class="btn btn-ghost" autofocus>Back to workout</button>
    </form>`;
  const field = dialog.querySelector("textarea");
  dialog.querySelector('[data-command="copy"]').addEventListener("click", async () => {
    const copied = await copyText(field.value, field);
    dialog.querySelector('[role="status"]').textContent = copied ? "Link copied" : "Link selected. Copy it from the menu.";
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

function howToHtml(ex) {
  const guide = howTo(ex.name);
  if (!guide && !ex.note) return "";
  return `<details class="howto" open>
    <summary>How to do it</summary>
    ${ex.note ? `<p class="small workout-cue">${h(ex.note)}</p>` : ""}
    ${guide?.intro ? `<p class="small muted">${h(guide.intro)}</p>` : ""}
    <ol class="howto-steps small">${(guide?.steps || []).map((x) => `<li>${h(x)}</li>`).join("")}</ol>
  </details>`;
}

function setRow(ex, set, i, sets, unit, bar) {
  const n = sets.slice(0, i + 1).filter((s) => s.side === set.side).length;
  const label = `<span class="set-label">Set ${n}${set.side ? `<small class="side side-${set.side}">${sideName[set.side]}</small>` : ""}</span>`;
  const check = `<button class="check" data-action="toggle" data-i="${i}" aria-pressed="${set.done}" aria-label="Mark set ${n}${set.side ? " " + sideName[set.side] : ""} done">✓</button>`;
  if (ex.checklist) return `<li class="set${set.done ? " is-done" : ""}">${label}<span class="set-fields"></span>${check}</li>`;
  if (ex.seconds) {
    return `<li class="set${set.done ? " is-done" : ""}">${label}
      <span class="set-fields">
        <label class="field"><input type="number" inputmode="numeric" min="1" value="${set.seconds ?? ""}" data-field="seconds" data-i="${i}" aria-label="Seconds"><span>sec</span></label>
        <button class="btn btn-small" data-action="time" data-i="${i}">▶ Start</button>
      </span>${check}</li>`;
  }
  return `<li class="set${set.done ? " is-done" : ""}">${label}
    <span class="set-fields">
      <span class="field stepper">
        <button data-action="step" data-i="${i}" data-d="-1" aria-label="Less weight">−</button>
        <input type="number" inputmode="decimal" step="any" min="0" placeholder="0" value="${(bar ? set.plates : set.weight) ?? ""}" data-field="weight" data-i="${i}" aria-label="${bar ? `Plates${bar.perSide ? " per side" : ""}` : "Weight"}">
        <button data-action="step" data-i="${i}" data-d="1" aria-label="More weight">+</button>
        <span>${unit}</span>
      </span>
      <label class="field"><span>×</span><input type="number" inputmode="numeric" min="0" value="${set.reps ?? ""}" data-field="reps" data-i="${i}" aria-label="Reps"></label>
      ${bar ? `<span class="set-total">= ${set.weight ?? bar.weight} ${unit}</span>` : ""}
    </span>${check}</li>`;
}

// Single-leg lifts: one row per set, left and right side by side.
function pairedGrid(sets, unit, bar) {
  const L = [];
  const R = [];
  sets.forEach((s, i) => (s.side === "R" ? R : L).push(i));
  const cell = (i, n, side) => {
    if (i == null) return `<div class="pair-cell empty" aria-hidden="true"></div>`;
    const s = sets[i];
    const what = `set ${n} ${sideName[side]}`;
    return `<div class="pair-cell${s.done ? " is-done" : ""}">
      <button class="pair-step" data-action="step" data-i="${i}" data-d="-1" aria-label="Less weight, ${what}">−</button>
      <input type="number" inputmode="decimal" step="any" min="0" placeholder="0" value="${(bar ? s.plates : s.weight) ?? ""}" data-field="weight" data-i="${i}" aria-label="${what} ${bar ? "plates" : "weight"}">
      <button class="pair-step" data-action="step" data-i="${i}" data-d="1" aria-label="More weight, ${what}">+</button>
      <span class="x">×</span>
      <input type="number" inputmode="numeric" min="0" value="${s.reps ?? ""}" data-field="reps" data-i="${i}" aria-label="${what} reps">
      <button class="check" data-action="toggle" data-i="${i}" aria-pressed="${s.done}" aria-label="Mark ${what} done">✓</button>
      ${bar ? `<span class="pair-total">= ${s.weight ?? bar.weight} ${unit}</span>` : ""}
    </div>`;
  };
  const head = (side) => `<span class="pair-head side side-${side}">${sideName[side]} <span class="muted">${unit} × reps</span></span>`;
  let html = `<div class="pair-grid"><span></span>${head("L")}${head("R")}`;
  for (let r = 0; r < Math.max(L.length, R.length); r++) html += `<span class="pair-n">${r + 1}</span>${cell(L[r], r + 1, "L")}${cell(R[r], r + 1, "R")}`;
  return `${html}</div>`;
}

const painLimit = () => (Number.isInteger(prefs.painLimit) ? prefs.painLimit : 3);

function viewExercise(dayId, index, dateParam) {
  if (!scheduledDay(dayId)) return viewHome();
  const date = dateParam || dateForDay(dayId);
  const day = planFor(dayId, date);
  const session = sessionFor(date, dayId);
  const ex = day.exercises[index];
  if (!ex) return viewDay(dayId, dateParam);
  const log = exerciseLog(session, ex);
  const prev = previousLog(ex.id, session);
  const media = store.data.media[ex.id] ?? {};
  const ctx = { session, ex, log, day, index, date };
  setTitle(ex.name);

  const prevText = prev
    ? `<p class="last"><strong>Last time</strong> · ${h(fmtDate(prev.session.date))}<br>${h(formatSets(prev.log.sets, logUnit(prev.log)))}</p>`
    : `<p class="last muted">First time logging this one. Numbers below are the program defaults; adjust them to what you actually do.</p>`;

  const prevEx = day.exercises[index - 1];
  const nextEx = day.exercises[index + 1];
  const q = `?date=${date}`;

  // Port note: "Change picture or video" offered a photo upload and an image link too. Photos are left
  // out (see README: no server to keep them and no published storage limit), and image links would be
  // network requests; the YouTube link stays.
  app.innerHTML = `
    <a class="back" href="#/day/${dayId}${q}">${icon("arrow-left")}${h(day.name)}</a>
    <header class="page-head workout-page-head" data-workout-date="${h(date)}">
      <div class="workout-heading"><p class="eyebrow">Exercise ${index + 1} of ${day.exercises.length}</p>
      <h1>${h(ex.name)}</h1>
      <p class="rx">${h(describe(ex))}</p></div>
    </header>
    <div class="ex-layout">
    <div class="ex-media">
      <figure class="picture">${exerciseImage(ex)}</figure>
      ${videoBlock(ex)}
      ${howToHtml(ex)}
      ${prevText}
    </div>
    <div class="ex-log">
      <div class="unit-row" id="unit-row"></div>
      <div class="bar-row" id="bar-row"></div>
      <div id="sets"></div>
      <div class="set-tools" id="set-tools"></div>
      <div class="pain-row" id="pain-row"></div>
    </div>
    <details class="media-edit">
      <summary>Change video</summary>
      <label>YouTube link<input type="url" placeholder="https://www.youtube.com/watch?v=…" value="${h(media.video ?? "")}" id="media-video"></label>
      <div class="row">
        <button class="btn" data-action="media-save">Save</button>
        <button class="btn btn-ghost" data-action="media-reset">Use default</button>
      </div>
    </details>
    </div>
    <nav class="ex-nav">
      ${prevEx ? `<a class="btn btn-ghost" href="#/day/${dayId}/${index - 1}${q}">${icon("chevron-left")}<span class="ex-nav-label">${h(prevEx.name)}</span></a>` : "<span></span>"}
      ${nextEx ? `<a class="btn" href="#/day/${dayId}/${index + 1}${q}"><span class="ex-nav-label">${h(nextEx.name)}</span>${icon("chevron-right")}</a>` : `<a class="btn" href="#/day/${dayId}${q}"><span class="ex-nav-label">Finish</span>${icon("chevron-right")}</a>`}
    </nav>`;

  const setsEl = app.querySelector("#sets");
  const toolsEl = app.querySelector("#set-tools");

  const unitEl = app.querySelector("#unit-row");
  const barEl = app.querySelector("#bar-row");
  const weighted = !ex.seconds && !ex.checklist;
  const barOn = () => hasBar(log);
  const enteredOf = (set) => (barOn() ? set.plates : set.weight);
  const setEntered = (set, value) => {
    if (barOn()) {
      set.plates = value;
      set.weight = totalFor(log, value);
    } else set.weight = value;
  };
  const recompute = () => { if (barOn()) log.sets.forEach((set) => { set.weight = totalFor(log, set.plates); }); };
  const renderSets = () => {
    const unit = logUnit(log);
    const bar = barOn() ? log.bar : null;
    const current = log.bar?.type ?? "none";
    barEl.innerHTML = weighted ? `
      <label for="bar-type" class="bar-label">Bar</label>
      <select id="bar-type">
        <option value="none"${current === "none" ? " selected" : ""}>No bar</option>
        ${BARS.map((b) => `<option value="${b.id}"${current === b.id ? " selected" : ""}>${b.name} (${b[unit === "kg" ? "kg" : "lb"]} ${unit})</option>`).join("")}
        <option value="custom"${current === "custom" ? " selected" : ""}>Other bar (type its weight)</option>
      </select>
      ${bar ? `
        <span class="field"><input id="bar-weight" type="number" inputmode="decimal" step="any" min="0" value="${bar.weight ?? ""}" aria-label="Bar weight"><span>${unit}</span></span>
        <div class="segmented" role="group" aria-label="Plates entered as">
          <button data-action="plate-mode" data-mode="total" aria-pressed="${!bar.perSide}">Plates total</button>
          <button data-action="plate-mode" data-mode="side" aria-pressed="${!!bar.perSide}">Per side</button>
        </div>
        <p class="small muted bar-hint">Enter only the plates${bar.perSide ? " on each side" : ""} for each set. The bar is added for you.</p>` : ""}` : "";
    unitEl.innerHTML = weighted
      ? `<span class="small muted" id="unit-label">Weights in</span>
         <div class="segmented" role="group" aria-labelledby="unit-label">
           ${["kg", "lb"].map((u) => `<button data-action="unit" data-unit="${u}" aria-pressed="${u === unit}">${u === "kg" ? "kg" : "lbs"}</button>`).join("")}
         </div>`
      : "";
    const sided = log.sets.some((s) => s.side);
    const paired = weighted && sided && log.sets.every((s) => s.side);
    const legacy = weighted && unsided(ex, log)
      ? `<div class="legacy-note"><p>These sets were saved before ${h(ex.name)} had separate left and right sides.</p>
          <button class="btn btn-small" data-action="split-sides">Split into left and right</button></div>`
      : "";
    setsEl.innerHTML = legacy + (paired
      ? pairedGrid(log.sets, unit, bar)
      : `<ol class="sets">${log.sets.map((s, i) => setRow(ex, s, i, log.sets, unit, bar)).join("")}</ol>`);
    const allDone = log.sets.length && log.sets.every((s) => s.done);
    toolsEl.innerHTML = `
      ${paired ? `<button class="btn btn-ghost" data-action="add-pair">+ Set</button>` : ""}
      ${sided ? ["L", "R"].map((side) => `<button class="btn btn-ghost" data-action="add" data-side="${side}">+ ${sideName[side]} set</button>${
          log.sets.some((s) => s.side === side) ? `<button class="btn btn-ghost" data-action="remove" data-side="${side}">− ${sideName[side]} set</button>` : ""}`).join("")
              : `<button class="btn btn-ghost" data-action="add">+ Add set</button>`}
      ${!sided && log.sets.length ? `<button class="btn btn-ghost" data-action="remove">− Remove last</button>` : ""}
      ${allDone ? "" : `<button class="btn btn-ghost" data-action="all">Tick all</button>`}`;
  };
  renderSets();

  // Pain during the exercise, 0-10. Shown on the day page and flagged over your limit (Settings).
  const painEl = app.querySelector("#pain-row");
  const renderPain = () => {
    if (ex.checklist) { painEl.innerHTML = ""; return; }
    const limit = painLimit();
    const pain = typeof log.pain === "number" ? log.pain : null;
    painEl.innerHTML = `
      <p class="pain-title"><strong>Pain during this exercise</strong> <span class="small muted">0 none, 10 worst · your limit ${limit}/10</span></p>
      <div class="pain-scale" role="group" aria-label="Pain during this exercise, 0 to 10">
        ${Array.from({ length: 11 }, (_, n) => `<button type="button" data-action="pain" data-v="${n}" aria-pressed="${pain === n}"${n > limit ? ' class="over"' : ""}>${n}</button>`).join("")}
      </div>
      ${pain == null ? "" : pain > limit
        ? `<p class="small st-low pain-note">Above your limit. Next time go lighter, do fewer reps or use a smaller range.</p>`
        : `<p class="small muted pain-note">Saved, within your limit.</p>`}`;
  };
  renderPain();

  // The glasses follow the exercise open here. A redraw caused by the glasses keeps their set.
  let glassIndex = log.sets.findIndex(set => !set.done);
  const selectGlass = () => publishSelection(ctx, glassIndex);
  if (!onSameExercise(session.id, ex.id)) selectGlass();
  const save = (select = true) => { persist(session, ex, log); if (select) selectGlass(); else glass?.change(() => {}); };

  app.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const i = Number(btn.dataset.i);
    const set = log.sets[i];
    if (Number.isInteger(i) && set) glassIndex = i;
    switch (btn.dataset.action) {
      case "pain": {
        const v = Number(btn.dataset.v);
        if (log.pain === v) delete log.pain; else log.pain = v;
        save(false);
        renderPain();
        break;
      }
      case "unit": {
        // Relabels this exercise's numbers (what the machine shows); nothing is converted.
        if (log.unit === btn.dataset.unit) break;
        log.unit = btn.dataset.unit;
        // A standard bar's weight follows the unit (45 lb <-> 20 kg); a typed-in bar keeps its number.
        if (barOn() && log.bar.type !== "custom") {
          log.bar.weight = presetWeight(log.bar.type, log.unit);
          recompute();
        }
        save();
        renderSets();
        break;
      }
      case "form-video": playFormVideo?.(ex.name); break;
      case "video-link": showVideoLink(btn.dataset.url); break;
      case "toggle": {
        // Port note: after a tick the glasses move on to the next set to do (the original showed the
        // ticked set as done until the next action).
        if (toggleSet(ctx, i)) glassIndex = -1;
        selectGlass();
        renderSets();
        break;
      }
      case "step": {
        const step = { kg: 2.5 }[logUnit(log)] ?? 5;
        const next = Math.max(0, (enteredOf(set) ?? 0) + step * Number(btn.dataset.d));
        applyWeight(i, next || null);
        break;
      }
      case "plate-mode":
        log.bar.perSide = btn.dataset.mode === "side";
        recompute();
        save();
        renderSets();
        break;
      case "time": {
        selectGlass();
        startHold(ctx, i, () => { if (setsEl.isConnected) renderSets(); });
        break;
      }
      case "split-sides":
        // Each old set becomes a left and a right set with the same numbers; edit the side that differed.
        log.sets = log.sets.flatMap((x) => [{ ...x, side: "L" }, { ...x, side: "R" }]);
        save();
        renderSets();
        break;
      case "add-pair": {
        for (const side of ["L", "R"]) {
          const last = [...log.sets].reverse().find((s) => s.side === side);
          log.sets.push({ side, weight: last?.weight ?? null, plates: last?.plates ?? null, reps: last?.reps ?? targetReps(ex), seconds: null, done: false });
        }
        glassIndex = log.sets.length - 1; save();
        renderSets();
        break;
      }
      case "add": {
        const side = btn.dataset.side ?? null;
        const last = [...log.sets].reverse().find((s) => s.side === side) ?? log.sets[log.sets.length - 1];
        log.sets.push({ side, weight: last?.weight ?? null, plates: last?.plates ?? null, reps: last?.reps ?? targetReps(ex), seconds: last?.seconds ?? ex.seconds ?? null, done: false });
        glassIndex = log.sets.length - 1; save();
        renderSets();
        break;
      }
      case "remove": {
        // Per-side work removes that side's last set; sets alternate sides, so the last one may not be it.
        const side = btn.dataset.side;
        const at = side ? log.sets.map((s) => s.side).lastIndexOf(side) : log.sets.length - 1;
        if (at >= 0) { stopTimer(log.sets[at].side || 'both'); log.sets.splice(at, 1); }
        glassIndex = log.sets.findIndex(s => !s.done);
        save();
        renderSets();
        break;
      }
      case "all":
        for (const key of new Set(log.sets.map(s => s.side || 'both'))) stopTimer(key);
        log.sets.forEach((s) => {
          if (!s.done && !ex.seconds && !ex.checklist && s.reps == null) s.reps = targetReps(ex);
          s.done = true;
        });
        if (glass.ensureStarted()) publishTimers();
        glassIndex = -1;
        save();
        renderSets();
        break;
      case "media-save": {
        const video = app.querySelector("#media-video").value.trim() || null;
        try {
          await store.setMedia(ex.id, video ? { video } : null);
        } catch (err) {
          toast(err?.message || "Couldn't save.");
          break;
        }
        route();
        break;
      }
      case "media-reset":
        await store.setMedia(ex.id, null).catch(() => toast("Couldn't save."));
        route();
        break;
    }
  });

  // Changing the weight on one set carries it forward to the later unfinished sets on the same side,
  // and fills in the other side's unfinished sets if they don't have a weight yet.
  function applyWeight(i, value) {
    const side = log.sets[i].side;
    log.sets.forEach((s, j) => {
      if (j === i || (j > i && !s.done && s.side === side) || (!s.done && s.side !== side && enteredOf(s) == null)) setEntered(s, value);
    });
    save();
    renderSets();
  }

  app.addEventListener("change", async (e) => {
    if (e.target.id === "bar-type") {
      const type = e.target.value;
      const entered = log.sets.map((set) => enteredOf(set));
      if (type === "none") {
        // The numbers in the boxes stay as typed; without a bar they are the whole weight.
        log.bar = { type: "none", weight: 0, perSide: false };
        log.sets.forEach((set, k) => { set.weight = entered[k]; delete set.plates; });
      } else {
        const weight = type === "custom" ? (barOn() ? log.bar.weight : null) : presetWeight(type, logUnit(log));
        log.bar = { type, weight, perSide: !!log.bar?.perSide };
        log.sets.forEach((set, k) => { set.plates = entered[k]; set.weight = totalFor(log, entered[k]); });
      }
      save();
      renderSets();
      if (type === "custom") app.querySelector("#bar-weight")?.focus();
      return;
    }
    if (e.target.id === "bar-weight") {
      const weight = e.target.value === "" ? 0 : Number(e.target.value);
      if (log.bar.type !== "custom" && weight !== presetWeight(log.bar.type, logUnit(log))) log.bar.type = "custom";
      log.bar.weight = weight;
      recompute();
      save();
      renderSets();
      return;
    }
    const field = e.target.dataset.field;
    if (field) {
      const i = Number(e.target.dataset.i);
      glassIndex = i;
      const v = e.target.value === "" ? null : Number(e.target.value);
      if (v != null && !(Number.isFinite(v) && v >= 0 && v <= 100000)) { toast("Enter a number from 0 to 100000."); renderSets(); return; }
      if (field === "weight") return applyWeight(i, v);
      log.sets[i][field] = v;
      save();
    }
  });
}

function workoutSummary(w) {
  if (!w || !w.exercises.length) return `<span class="muted">No exercises yet${w?.dayId ? ", so this day shows as a rest day" : ""}.</span>`;
  const names = w.exercises.map((e) => e.name);
  const shown = names.slice(0, 4).join(", ") + (names.length > 4 ? `, +${names.length - 4} more` : "");
  return `<strong>${names.length} exercise${names.length === 1 ? "" : "s"}</strong> <span class="muted">· ${h(shown)}</span>`;
}

// Workouts page: which workout cards are open. The set survives redraws of the page in place (Add, Delete, a
// schedule change, Save all) and is dropped when you navigate, so each visit starts with every workout collapsed.
// It is keyed by the hash the page was drawn for and by card index: a redraw re-parses the program text, so the
// section objects are new each time. viewWorkouts' beforeRoute fills it from the cards on screen just before
// each redraw.
let workoutsOpen = null; // { hash: string, open: Set<number>, aiPromptOpen: boolean } | null

// The read-only line under a workout's name in its collapsed header, e.g. "Not scheduled".
// Port note: the original line started with the workout's section; there is one program now.
function workoutMeta(sec) {
  const day = sec.dayId ? ALL_DAYS.find((d) => d.id === sec.dayId) : null;
  return day ? `Every ${day.name}` : "Not scheduled";
}

// Port note: the original Workouts page also had a section selector on each workout and a section of
// training phases; those are personal, non-gym features and are left out.
const WORKOUT_EXAMPLE = `WORKOUT - Lower body
Single-leg leg press, 3s lowering: L 4x6-8, R 2x6-8 r90
Hamstring curl: 3x10 @ 40kg r2m
Couch stretch: 2x45s each r60
Foam roll quads: 2 min r0`;

const AI_WORKOUT_PROMPT = `I want to create a workout plan for my workout app. Here are the specs:

- On the first line, start with WORKOUT - followed by a short name for the workout.
- Write one exercise per line. Put a colon after the exercise name, then the sets, reps, or duration.
- Use 3x10 for three sets of ten reps, or 3x6-8 for a rep range.
- Use L 4x6-8, R 2x6-8 for different left and right set counts. Use 2x8 each for two sets per side.
- Use 2 min for one timed exercise or 2x45s for two timed sets.
- Add a starting weight such as @ 40kg or @ 90lb only if I provide one.
- Put rest at the end. r60 means 60 seconds, r2m means two minutes, and r0 means no rest.
- Add coaching cues after a comma in the exercise name, before the colon. For cardio intervals, put the interval pattern there and use the total duration after the colon.
- Return the workout in one plain-text code block. Leave out bullets, section headings, and commentary.

A sample workout looks like this:

\`\`\`text
${WORKOUT_EXAMPLE}
\`\`\`

Here's the workout I want you to create for me below:
===================================================

`;

// Keep prompt edits while the app is open, including redraws of the Workouts page.
let aiPromptDraft = AI_WORKOUT_PROMPT;

function viewWorkouts() {
  setTitle("Workouts");
  const split = splitSections(store.data.programText);
  const notes = split.notes;
  const sections = split.sections;

  // A different hash than the last draw means you arrived here, so start collapsed. The same hash means a
  // redraw (rerender() calls route() without changing the hash), so keep what was open.
  const hash = currentHash();
  const entering = workoutsOpen?.hash !== hash;
  if (entering) workoutsOpen = { hash, open: new Set(), aiPromptOpen: false };
  const open = workoutsOpen.open;

  const dayOptions = (selected) => `<option value="">Not scheduled</option>` +
    DAYS.map((d) => `<option value="${d.id}"${selected === d.id ? " selected" : ""}>Every ${d.name}</option>`).join("");
  // Each workout is a disclosure: the .help class brings the shared box and chevron. Nothing in <summary> is
  // editable: a field inside a summary toggles the card when tapped and takes Space and Enter from the
  // keyboard. The fields live in .wc-body and appear when the card is open.
  const card = (sec, i) => `
    <details class="help workout-card" data-i="${i}"${open.has(i) ? " open" : ""}>
      <summary>
        <span class="wc-label">
          <span class="wc-title" id="wc-title-${i}">${h(sec.name || "Untitled")}</span>
          <span class="wc-meta small muted" id="wc-meta-${i}">${h(workoutMeta(sec))}</span>
          <span class="wc-count small" id="wc-count-${i}">${workoutSummary(program.workouts[i])}</span>
        </span>
      </summary>
      <div class="wc-body">
        <div class="wc-head">
          <input hidden class="wc-name" id="wc-name-${i}" data-i="${i}" value="${h(sec.name)}" placeholder="Workout name" aria-label="Workout name">
          <select class="wc-day" id="wc-day-${i}" data-i="${i}" aria-label="When it's scheduled">${dayOptions(sec.dayId)}</select>
        </div>
        <textarea class="wc-text" id="wc-text-${i}" data-i="${i}" rows="${Math.min(14, Math.max(3, sec.lines.length + 1))}" spellcheck="false" placeholder="Paste the full workout here, or write one exercise per line.&#10;Goblet squat: 3x10 @ 16kg" aria-label="Exercises">${h(sec.lines.join("\n"))}</textarea>
        <p class="wc-summary small" id="wc-sum-${i}">${workoutSummary(program.workouts[i])}</p>
        <div class="row wc-actions">
          <button class="btn btn-ghost btn-small" data-action="wc-rename" data-i="${i}" aria-controls="wc-name-${i}" aria-expanded="false">Rename</button>
          <button class="btn btn-ghost btn-small" data-action="wc-today" data-i="${i}">Use today</button>
          <button class="btn btn-ghost btn-small" data-action="wc-copy" data-i="${i}">Copy</button>
          <button class="btn btn-ghost btn-small wc-delete" data-action="wc-delete" data-i="${i}">Delete</button>
        </div>
      </div>
    </details>`;

  app.innerHTML = `
    <header class="page-head">
      <h1>Workouts</h1>
      <p class="muted">Your saved workouts. Schedule each one on a weekday, or keep it unscheduled and use it on any day from that day's page. Changes save as you type.</p>
    </header>
    <details class="help" id="ai-workout-help"${workoutsOpen.aiPromptOpen ? " open" : ""}>
      <summary>Create a workout with AI</summary>
      <p class="small">Paste this prompt into your AI chat and add your workout requirements below the <code>=====</code> line. You can edit the prompt here before copying it. For example, try adding “Write me a leg day workout for a tennis player.”</p>
      <p class="small">To use the reply, open a date in Week, paste it into <strong>Paste a workout for this day</strong>, and tap <strong>Use this workout</strong>. To save it for later, tap <strong>Add workout</strong> and paste the full reply into the exercise box.</p>
      <label class="plan-field" for="ai-workout-prompt">Editable AI prompt</label>
      <textarea id="ai-workout-prompt" rows="9" spellcheck="false">${h(aiPromptDraft)}</textarea>
      <div class="row">
        <button class="btn btn-small" data-action="copy-ai-prompt">Copy AI prompt</button>
        <button class="btn btn-ghost btn-small" data-action="reset-ai-prompt">Reset prompt</button>
      </div>
    </details>
    <div class="workout-list">${sections.map(card).join("")}</div>
    <button class="btn btn-ghost add-workout" data-action="wc-add">+ Add workout</button>

    ${workoutFormatHelp()}

    <details class="help">
      <summary>Edit everything as one text</summary>
      <p class="small muted">The whole program in one box, for pasting a complete new plan. Start each workout with a day name (<code>MONDAY - legs</code>) or <code>WORKOUT - name</code> for one that isn't scheduled.</p>
      <textarea id="program-text" spellcheck="false" rows="16">${h(store.data.programText)}</textarea>
      <div class="row">
        <button class="btn" data-action="save-all">Save all</button>
        <button class="btn btn-ghost" data-action="default">Restore starter plan</button>
      </div>
    </details>`;

  const bulk = app.querySelector("#program-text");
  const promptHelp = app.querySelector("#ai-workout-help");
  const promptArea = app.querySelector("#ai-workout-prompt");
  // Keep a card's read-only header in step with its fields. It writes the existing nodes instead of
  // redrawing the list, so the field you are typing in keeps its focus and caret.
  const paintHead = (i) => {
    const sec = sections[i];
    const title = app.querySelector(`#wc-title-${i}`);
    if (title) title.textContent = sec.name || "Untitled";
    const meta = app.querySelector(`#wc-meta-${i}`);
    if (meta) meta.textContent = workoutMeta(sec);
  };
  let saveTimer = null;
  const commit = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    const text = joinSections(notes, sections);
    if (text === store.data.programText) return;
    store.setProgramText(text).catch(() => toast("Couldn't save."));
    program = parseProgram(text);
    sections.forEach((_, i) => {
      const summary = workoutSummary(program.workouts[i]);
      const el = app.querySelector(`#wc-sum-${i}`);
      if (el) el.innerHTML = summary;
      const count = app.querySelector(`#wc-count-${i}`);
      if (count) count.innerHTML = summary;
      paintHead(i);
    });
    if (document.activeElement !== bulk) bulk.value = text;
    glassProgramChanged();
  };
  // Which cards are open, read from the page. The page is the only always-current record: Chrome can deliver the
  // "toggle" event for a tap after a redraw that follows straight away, so a set kept from toggle events can miss it.
  const readOpen = () => new Set([...app.querySelectorAll(".workout-card[open]")].map((d) => Number(d.dataset.i)));
  let nextOpen = null; // Add and Delete set this: the open cards for the next draw, already re-indexed
  // Runs at the start of every route(), while this view's cards are still mounted. It flushes pending auto-edits.
  // Leaving for another hash (another page, or this page with a different query) forgets the open cards; staying
  // on the same hash is a redraw, which carries them over.
  beforeRoute = () => {
    if (saveTimer) commit();
    if (currentHash() !== hash) workoutsOpen = null;
    else {
      workoutsOpen.open = nextOpen ?? readOpen();
      workoutsOpen.aiPromptOpen = promptHelp.open;
    }
    aiPromptDraft = promptArea.value;
  };
  const queueSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(commit, 600);
  };
  // Draw the page again from the stored program, keeping the scroll position.
  const redraw = () => {
    const y = window.scrollY;
    route();
    window.scrollTo(0, y);
  };
  // Save the cards' edits first, then redraw. For changes made through the cards only: commit() rebuilds the
  // program from this view's sections and notes, so it would undo a program saved some other way (Save all).
  const rerender = () => {
    commit();
    redraw();
  };

  app.addEventListener("input", (e) => {
    const t = e.target;
    const i = Number(t.dataset.i);
    if (t.classList.contains("wc-name")) {
      sections[i].name = t.value.replace(/\s+/g, " ").trim();
      paintHead(i); // the title follows each keystroke; the save itself stays debounced
    }
    else if (t.classList.contains("wc-text")) {
      const pasted = e.inputType === "insertFromPaste" ? namedWorkoutReply(t.value) : null;
      if (pasted) {
        sections[i].name = pasted.name;
        t.value = pasted.lines.join("\n");
        app.querySelector(`#wc-name-${i}`).value = pasted.name;
        paintHead(i);
      }
      sections[i].lines = t.value.split("\n").map(line => line.trimEnd());
    }
    else return;
    queueSave();
  });
  app.addEventListener("focusout", (e) => { if (saveTimer && e.target.closest(".workout-card")) commit(); });

  app.addEventListener("change", (e) => {
    if (!e.target.classList.contains("wc-day")) return;
    const i = Number(e.target.dataset.i);
    const dayId = e.target.value || null;
    const moved = dayId ? sections.filter((sec, j) => j !== i && sec.dayId === dayId) : [];
    moved.forEach((sec) => { sec.dayId = null; });
    sections[i].dayId = dayId;
    if (moved.length) toast(`${moved.map((m) => m.name || "Untitled").join(", ")} is no longer scheduled on ${ALL_DAYS.find((d) => d.id === dayId).name}`);
    rerender();
  });

  app.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const i = Number(btn.dataset.i);
    const sec = sections[i];
    switch (btn.dataset.action) {
      case "copy-ai-prompt":
        toast(await copyText(promptArea.value, promptArea) ? "AI prompt copied" : "Prompt selected. Copy it from your keyboard or menu.");
        break;
      case "reset-ai-prompt":
        promptArea.value = AI_WORKOUT_PROMPT;
        promptArea.scrollTop = 0;
        toast("Default prompt restored");
        break;
      case "wc-add": {
        sections.push({ dayId: null, name: "New workout", lines: [] });
        nextOpen = readOpen().add(sections.length - 1);
        rerender();
        app.querySelector(`#wc-text-${sections.length - 1}`)?.focus();
        break;
      }
      case "wc-rename": {
        const name = app.querySelector(`#wc-name-${i}`);
        name.hidden = !name.hidden;
        btn.setAttribute("aria-expanded", String(!name.hidden));
        if (!name.hidden) {
          name.focus();
          name.select();
        }
        break;
      }
      case "wc-delete": {
        if (!(await askConfirm(`Delete "${sec.name || "Untitled"}"? Workouts you've already logged stay in your history.`, "Delete"))) return;
        sections.splice(i, 1);
        // Cards after the deleted one move up one index; carry their open state with them.
        nextOpen = new Set([...readOpen()].filter((j) => j !== i).map((j) => (j > i ? j - 1 : j)));
        rerender();
        break;
      }
      case "wc-copy": {
        const text = [sectionHeader(sec), ...sec.lines].join("\n");
        try {
          await navigator.clipboard.writeText(text);
          toast("Copied");
        } catch {
          const ta = app.querySelector(`#wc-text-${i}`);
          ta.focus();
          ta.select();
          toast("Selected. Copy it from your keyboard or menu.");
        }
        break;
      }
      case "wc-today": {
        commit();
        const today = todayISO();
        const dayId = todayDayId();
        const session = sessionFor(today, dayId);
        if (sec.dayId === dayId) { delete session.plan; persist(session); }
        else setDayPlan(session, { name: sec.name, savedName: sec.name || undefined, text: sec.lines.join("\n") });
        glassFollowDay(dayId, today);
        go(`#/day/${dayId}?date=${today}`);
        break;
      }
      case "save-all": {
        const parsed = parseProgram(bulk.value);
        if (!parsed.workouts.length) return toast("No workouts found. Start each one with a day name or WORKOUT - name.");
        // The box replaces the whole program, so drop a card edit still waiting to save: it belongs to the old
        // program, and commit() (here or in beforeRoute) would write the old cards back over the new text.
        clearTimeout(saveTimer);
        saveTimer = null;
        try {
          await store.setProgramText(bulk.value);
        } catch (err) {
          // Leave the page as it is, so your text stays in the box for another try.
          console.error(err);
          return toast("Couldn't save. Your text is still in the box.");
        }
        program = parsed;
        toast("Workouts saved");
        glassProgramChanged();
        // Not rerender(): its commit() would rebuild the program from the old cards and save that instead.
        redraw();
        break;
      }
      case "default":
        if (await askConfirm("Put the starter plan in the box? Nothing changes until you press Save all.", "Use starter plan")) bulk.value = DEFAULT_PROGRAM_TEXT;
        break;
    }
  });
}

// Port note: the original Settings page also had a cuff setting (non-gym) and an Account section for
// its server sign-in. Workout Glass adds the pain limit (the original set it on its Tests page), a
// Glasses section, and a "Your data" section in place of Account; backup gains copy and paste fallbacks,
// because a WebView inside the Even app may not save downloads.
function viewSettings() {
  setTitle("Settings");
  app.innerHTML = `
    <header class="page-head"><h1>Settings</h1></header>
    <div class="settings">
      <label>Default weight unit
        <select id="unit"><option value="kg"${prefs.unit === "kg" ? " selected" : ""}>kg</option><option value="lb"${prefs.unit === "lb" ? " selected" : ""}>lb</option></select>
      </label>
      <p class="small muted">New exercises start in this unit. Switch any exercise between kg and lbs on its own page; it remembers.</p>
      <label>Rest timer after each set
        <select id="rest">${[0, 45, 60, 90, 120, 180].map((sec) => `<option value="${sec}"${prefs.rest === sec ? " selected" : ""}>${sec ? fmtTime(sec) : "Off"}</option>`).join("")}</select>
      </label>
      <label>Pain limit
        <select id="pain-limit">${Array.from({ length: 11 }, (_, n) => `<option value="${n}"${painLimit() === n ? " selected" : ""}>${n}/10</option>`).join("")}</select>
      </label>
      <p class="small muted">Pain you rate above this on an exercise is flagged on the day page.</p>
    </div>

    <h2>Appearance</h2>
    ${appearanceHtml()}

    <div id="glass-settings-host"></div>

    <h2>Your data</h2>
    <div class="account"><p>Saved on this phone only, in the Even Realities app's storage for Workout Glass. There is no account and no server, and nothing is sent anywhere.</p>
      <p><strong>Uninstalling Workout Glass deletes this data.</strong> Download or copy a backup first.</p></div>

    <h2>Backup</h2>
    <div class="row">
      <button class="btn btn-ghost" data-action="csv">Download spreadsheet (CSV)</button>
      <button class="btn btn-ghost" data-action="export">Download backup</button>
      <button class="btn btn-ghost" data-action="copy-backup">Copy backup</button>
      <label class="btn btn-ghost">Restore backup<input type="file" accept="application/json,.json,text/plain" data-action="import" hidden></label>
    </div>
    <div id="export-out"></div>
    <details class="help">
      <summary>Restore from pasted text</summary>
      <textarea id="import-text" rows="5" spellcheck="false" placeholder="Paste a Workout Glass backup here" aria-label="Backup to restore"></textarea>
      <div class="row"><button class="btn" data-action="import-text">Restore</button></div>
    </details>
    <div id="import-problems" role="status"></div>

    <h2>Delete all data</h2>
    <div class="account erase">
      <p>Deletes everything Workout Glass keeps on this phone: every logged workout and its history, body weight,
        pain ratings, the workouts you wrote, form-video links, settings and appearance. The app then starts again
        with the starter plan, as on a new install.</p>
      <p><strong>This cannot be undone.</strong> Download or copy a backup first if you might want any of it back.</p>
      <details class="help">
        <summary>Delete all data…</summary>
        <label for="erase-confirm">To confirm, type <strong>${ERASE_PHRASE}</strong></label>
        <input id="erase-confirm" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="erase-note">
        <p id="erase-note" class="small muted">The button stays off until the words match.</p>
        <div class="row"><button class="btn btn-danger" data-action="erase" disabled>Delete all data</button></div>
      </details>
    </div>
    <p class="small muted settings-foot">Workout Glass ${h(appVersion)} · MIT licence · Not medical advice.</p>`;

  const changePref = (key, value) => {
    prefs[key] = value;
    savePrefs();
    store.setPrefs(prefs).catch(() => {});
  };
  app.querySelector("#unit").addEventListener("change", (e) => changePref("unit", e.target.value));
  app.querySelector("#rest").addEventListener("change", (e) => changePref("rest", Number(e.target.value)));
  app.querySelector("#pain-limit").addEventListener("change", (e) => changePref("painLimit", Number(e.target.value)));
  wireAppearance(app.querySelector(".appearance"));
  glassSettings(app.querySelector("#glass-settings-host"));
  // The delete button is enabled only while the typed words match (eraseConfirmed in util.js).
  const eraseInput = app.querySelector("#erase-confirm");
  const eraseButton = app.querySelector('[data-action="erase"]');
  eraseInput.addEventListener("input", () => { eraseButton.disabled = !eraseConfirmed(eraseInput.value); });
  const out = app.querySelector("#export-out");
  // A download may do nothing inside the Even app, so every export also shows its text with a Copy button.
  const showOutput = (label, text) => {
    out.innerHTML = `<p class="small muted">${h(label)} If nothing was saved, copy the text below and paste it into a note or a file.</p>
      <textarea id="export-text" rows="5" readonly spellcheck="false" aria-label="${h(label)}"></textarea>
      <div class="row"><button class="btn btn-ghost btn-small" data-action="copy-output">Copy text</button></div>`;
    out.querySelector("#export-text").value = text;
  };
  app.addEventListener("click", async (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    switch (action) {
      case "csv": {
        const csv = toCsv();
        saveFile(csv, `workouts-${todayISO()}.csv`, "text/csv");
        showOutput("Spreadsheet (CSV).", csv);
        break;
      }
      case "export": {
        const json = backupDocument(store.data, Date.now(), appVersion);
        saveFile(json, `workouts-${todayISO()}.json`, "application/json");
        showOutput("Backup (JSON).", json);
        break;
      }
      case "copy-backup": {
        const json = backupDocument(store.data, Date.now(), appVersion);
        showOutput("Backup (JSON).", json);
        toast((await copyText(json, out.querySelector("#export-text"))) ? "Backup copied" : "Select the text and copy it.");
        break;
      }
      case "copy-output": {
        const area = out.querySelector("#export-text");
        toast((await copyText(area.value, area)) ? "Copied" : "Select the text and copy it.");
        break;
      }
      case "import-text":
        await restore(app.querySelector("#import-text").value);
        break;
      case "erase":
        await eraseEverything(eraseInput, eraseButton);
        break;
    }
  });

  app.querySelector('[data-action="import"]').addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5_000_000) return showProblems(["The file is larger than 5 MB"]);
    await restore(await file.text());
  });
}

function showProblems(problems) {
  const el = app.querySelector("#import-problems");
  if (!el) return;
  el.innerHTML = problems.length ? `<div class="card"><p><strong>Backup refused. Nothing was changed.</strong></p><ul class="small">${problems.map(p => `<li>${h(p)}</li>`).join("")}</ul></div>` : "";
}

/**
 * Delete all data, then restart the app as a first run. The typed words are checked again here, so the action
 * cannot run from a stale or scripted click. Timers stop first so nothing saves during the erase; the reload
 * drops every in-memory state (the glasses selection, the gym clock, unsaved boxes) along with the data.
 */
async function eraseEverything(input, button) {
  if (!eraseConfirmed(input?.value)) { toast(`Type ${ERASE_PHRASE} to confirm.`); return; }
  button.disabled = true;
  input.disabled = true;
  stopAllTimers();
  try {
    await store.eraseAll();
  } catch (err) {
    // The store is sealed either way; the restarted app shows whatever the phone still holds.
    console.error("Delete all data: a removal was refused", err);
  }
  location.reload();
}

// Check the whole backup first; replace the data only when it is valid and you confirm.
async function restore(text) {
  const result = parseBackup(text);
  if (!result.ok) { showProblems(result.problems); toast("That file isn't a valid backup from this app."); return; }
  showProblems([]);
  const count = Object.keys(result.data.sessions).length;
  const skipped = [
    result.skipped.sessions ? `${result.skipped.sessions} records of features this app does not have` : "",
    result.skipped.photos ? `${result.skipped.photos} uploaded photos` : "",
    ...result.skipped.other,
  ].filter(Boolean);
  const note = skipped.length ? ` Not used by this app and skipped: ${skipped.join(", ")}.` : "";
  if (!(await askConfirm(`Replace everything in the app with this backup (${count} workout${count === 1 ? "" : "s"})?${note}`, "Restore"))) return;
  try {
    stopAllTimers();
    await store.replaceAll(result.data);
  } catch (err) {
    console.error(err);
    showProblems([err?.message || "The backup could not be saved."]);
    return;
  }
  unsaved.clear();
  planCache.clear();
  applySavedPrefs(store.data.prefs);
  program = parseProgram(store.data.programText);
  glassProgramChanged(true);
  toast("Backup restored");
  route();
}

function saveFile(text, filename, type) {
  try {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (err) {
    console.warn("Download unavailable", err);
  }
}

// One row per set, ready for Excel or Google Sheets. Same columns as the original ("result" held test
// results there and is empty here).
function toCsv() {
  const cell = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = [["date", "day", "exercise", "side", "set", "weight", "unit", "reps", "seconds", "done", "bar", "plates", "result", "pain"]];
  const sessions = Object.values(store.data.sessions).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const s of sessions) {
    if (s.dayId === "body") {
      if (s.bodyWeight) rows.push([s.date, "", "Body weight", "", "", s.bodyWeight, s.unit || prefs.unit, "", "", "yes"]);
      continue;
    }
    const day = scheduledDay(s.dayId)?.name ?? s.dayId;
    for (const log of Object.values(s.exercises ?? {})) {
      const seen = {};
      for (const set of log.sets) {
        const n = (seen[set.side] = (seen[set.side] ?? 0) + 1);
        const bar = hasBar(log) ? log.bar.weight : "";
        rows.push([s.date, day, log.name, set.side ? sideName[set.side] : "", n, set.weight, set.weight ? logUnit(log) : "", set.reps, set.seconds, set.done ? "yes" : "no", bar, hasBar(log) ? set.plates ?? 0 : "", "", log.pain ?? ""]);
      }
    }
  }
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

function viewProgress() {
  setTitle("Progress");
  renderProgress(app, { store, program, planFor, rerender: route });
}

// ---------- router ----------

function route() {
  beforeRoute?.(); beforeRoute = null;
  // Each view attaches its own listeners, so swap in a fresh container.
  const fresh = app.cloneNode(false);
  app.replaceWith(fresh);
  app = fresh;

  const [path, query] = currentHash().slice(1).split("?");
  const parts = path.split("/").filter(Boolean);
  const q = new URLSearchParams(query);
  const tab = parts[0] === "settings" ? "settings" : parts[0] === "progress" ? "progress" : parts[0] === "program" || parts[0] === "workouts" ? "program" : "week";
  nav.querySelectorAll("a").forEach((a) => a.setAttribute("aria-current", a.dataset.tab === tab ? "page" : "false"));

  if (parts[0] === "day" && parts[1]) {
    if (parts[2] != null) viewExercise(parts[1], Number(parts[2]), q.get("date"));
    else viewDay(parts[1], q.get("date"));
  } else if (parts[0] === "progress") viewProgress();
  else if (parts[0] === "settings") viewSettings();
  else if (parts[0] === "program" || parts[0] === "workouts") viewWorkouts();
  else viewHome(q.get("week"));
  mountGymControls?.(app.querySelector('.workout-page-head'));
}

let lastPath = null;
const currentHash = () => location.hash;

function go(hash) {
  location.hash = hash;
}

function onNavigate() {
  route();
  const path = currentHash().split("?")[0];
  if (path !== lastPath) window.scrollTo(0, 0);
  lastPath = path;
}

// Redraw after a change made on the glasses, unless you're typing.
function redrawAfterGlasses() {
  const active = document.activeElement;
  if (active && active.matches("input, textarea, select")) return;
  const y = window.scrollY;
  route();
  window.scrollTo(0, y);
}

// Settings > Appearance: light/dark and a style. Per device.
function appearanceHtml() {
  const a = loadAppearance();
  const modes = [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]];
  return `<div class="appearance">
    <div class="appearance-mode">
      <span id="mode-label">Light or dark</span>
      <div class="segmented" role="group" aria-labelledby="mode-label">
        ${modes.map(([id, label]) => `<button type="button" data-mode-pick="${id}" aria-pressed="${a.mode === id}">${label}</button>`).join("")}
      </div>
    </div>
    <p class="small muted">Auto follows your phone's setting.</p>
    <div class="style-grid" role="group" aria-label="Style">
      ${STYLES.map((st) => `<button type="button" class="style-card" data-style-pick="${st.id}" aria-pressed="${a.style === st.id}">
        <span class="style-head"><span class="style-name" style="font-family: ${st.id === "clinic" ? "'Barlow Condensed'" : `'${st.display}'`}, sans-serif">${h(st.name)}</span><span class="style-check">${a.style === st.id ? "In use" : ""}</span></span>
        <span class="style-blurb" style="font-family: ${st.id === "clinic" ? "system-ui" : `'${st.text}'`}, sans-serif">${h(st.blurb)}</span>
        <span class="style-swatches">
          ${["light", "dark"].map((m) => `<span class="style-swatch" style="background:${st.swatch[m][0]};color:${m === "dark" ? "#f2f2f2" : "#1a1a1a"}"><i style="background:${st.swatch[m][1]}"></i><i style="background:${st.swatch[m][2]}"></i>${m}</span>`).join("")}
        </span>
        <span class="style-fonts">${h(st.display)} + ${h(st.text)}</span>
      </button>`).join("")}
    </div>
  </div>`;
}

function wireAppearance(el) {
  if (!el) return;
  loadAllStyleFonts();
  el.addEventListener("click", (e) => {
    const mode = e.target.closest("[data-mode-pick]")?.dataset.modePick;
    const style = e.target.closest("[data-style-pick]")?.dataset.stylePick;
    if (!mode && !style) return;
    const a = { ...loadAppearance(), ...(mode ? { mode } : {}), ...(style ? { style } : {}) };
    saveAppearance(a);
    el.querySelectorAll("[data-mode-pick]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modePick === a.mode)));
    el.querySelectorAll("[data-style-pick]").forEach((b) => {
      const on = b.dataset.stylePick === a.style;
      b.setAttribute("aria-pressed", String(on));
      b.querySelector(".style-check").textContent = on ? "In use" : "";
    });
  });
}

// Settings saved with the store override the defaults.
function applySavedPrefs(saved) {
  if (!saved) return;
  if (saved.unit) prefs.unit = saved.unit;
  prefs.viewUnit = saved.viewUnit ?? null;
  if (saved.rest != null) prefs.rest = saved.rest;
  if (Number.isInteger(saved.painLimit)) prefs.painLimit = saved.painLimit;
}

// ---------- glasses ----------
// What the glasses show is glass.snapshot (the gym clock, the selected set and the timers), drawn by
// src/glass/panels.ts. The gestures below act on the same session data and timers as the phone's buttons,
// and the phone page is redrawn after each one, so the two stay in step both ways.

let glassPickIndex = 0;
let glassPickerDate = "";
const glassListeners = new Set();
const notifyGlasses = () => { for (const fn of glassListeners) fn(); };

/** The session, workout and exercise the glasses are on. index is -1 on a day with no exercises. */
function glassTarget() {
  const sel = glass.snapshot.selection;
  if (sel && splitSessionId(sel.sessionId)[0] === todayISO()) {
    const [date, dayId] = splitSessionId(sel.sessionId);
    const day = planFor(dayId, date);
    const index = day ? day.exercises.findIndex(ex => ex.id === sel.exerciseId) : -1;
    if (day && index >= 0) return { date, dayId, day, index };
  }
  return defaultTarget(todayISO(), todayDayId());
}

/** A day's first exercise that still has sets to do (the first exercise when all are done). */
function defaultTarget(date, dayId) {
  const day = planFor(dayId, date);
  if (!day || !day.exercises.length) return { date, dayId, day, index: -1 };
  const session = sessionFor(date, dayId);
  const index = day.exercises.findIndex(ex => { const log = session.exercises[ex.id]; return !log || log.sets.some(s => !s.done); });
  return { date, dayId, day, index: Math.max(0, index) };
}

const onSameExercise = (sessionId, exerciseId) => {
  const sel = glass?.snapshot.selection;
  return !!sel && sel.sessionId === sessionId && sel.exerciseId === exerciseId;
};

/** Publish one set as the glasses' selection: the given set, else the first not done, else the last. */
function publishSelection(ctx, setIndex = -1) {
  const { session, ex, log, day, index } = ctx;
  if (session.date !== todayISO() || !log.sets.length) return;
  let i = setIndex >= 0 && setIndex < log.sets.length ? setIndex : log.sets.findIndex(s => !s.done);
  if (i < 0) i = log.sets.length - 1;
  const set = log.sets[i];
  const sameSide = log.sets.filter(s => (s.side ?? null) === (set.side ?? null));
  const value = n => Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? n : null;
  glass.change(s => {
    s.selection = { sessionId: session.id, workout: (day.focus || day.name || day.id).slice(0, 160) || "Workout",
      exerciseId: ex.id.slice(0, 160), name: ex.name.slice(0, 160), setNumber: sameSide.indexOf(set) + 1,
      setCount: sameSide.length, side: set.side || null, completed: !!set.done, kind: ex.checklist ? 'checklist' : ex.seconds ? 'hold' : 'reps',
      target: { reps: value(targetReps(ex)), seconds: value(ex.seconds), weight: value(ex.defaultWeight), unit: ex.defaultUnit || logUnit(log) || null },
      logged: { reps: value(set.reps), seconds: value(set.seconds), weight: value(set.weight), unit: logUnit(log) || null },
      next: day.exercises[index + 1]?.name.slice(0, 160) ?? null,
      // 1.1.1: every set for the glasses' set list, in the order they are done. A done set carries what was
      // logged; a set to do carries the values its boxes on the phone show (last time's or the program's).
      sets: log.sets.slice(0, MAX_SETS).map(item => ({ side: item.side || null, done: !!item.done, reps: value(item.reps),
        seconds: value(item.seconds), weight: value(item.weight), unit: logUnit(log) || null })),
      current: i < MAX_SETS ? i : null };
  });
}

function contextFor(target) {
  const ex = target.day.exercises[target.index];
  const session = sessionFor(target.date, target.dayId);
  return { session, ex, log: exerciseLog(session, ex), day: target.day, index: target.index, date: target.date };
}

function selectTarget(target, setIndex = -1) {
  if (target.index < 0) { glass.change(s => { s.selection = null; }); return; }
  publishSelection(contextFor(target), setIndex);
}

/** The glasses follow a day whose plan just changed on the phone. */
function glassFollowDay(dayId, date) {
  selectTarget(defaultTarget(date, dayId));
  notifyGlasses();
}

/** After the workouts text changes: keep the selection if its exercise still exists, else start over. */
function glassProgramChanged(reset = false) {
  planCache.clear();
  const sel = glass.snapshot.selection;
  if (reset || !sel) { selectTarget(defaultTarget(todayISO(), todayDayId())); notifyGlasses(); return; }
  const [date, dayId] = splitSessionId(sel.sessionId);
  const day = planFor(dayId, date);
  if (!day || !day.exercises.some(ex => ex.id === sel.exerciseId)) selectTarget(defaultTarget(todayISO(), todayDayId()));
  notifyGlasses();
}

/** A timer's live view by key, for the press rules below. */
function liveTimer(key, now) {
  if (!glass.gymToday) return null;
  const chain = glass.snapshot.timers.find(t => t.key === key);
  return chain ? timerPhase(chain, now) : null;
}

/** Rest-day choices: saved workouts with exercises. */
function pickChoices() {
  return program.workouts.filter(w => w.exercises.length);
}

function pickState(onSwipe = false) {
  const target = glassTarget();
  if (target.index >= 0) return null;
  if (!onSwipe && glassPickerDate !== target.date) return null;
  const choices = pickChoices();
  if (!choices.length) return null;
  glassPickIndex = ((glassPickIndex % choices.length) + choices.length) % choices.length;
  return { target, choices, choice: choices[glassPickIndex] };
}

/** If the phone shows an exercise of this session, move it to the given exercise; else just redraw. */
function phoneFollow(target) {
  const [path] = currentHash().slice(1).split("?");
  const parts = path.split("/").filter(Boolean);
  const onExercise = parts[0] === "day" && parts[2] != null;
  if (onExercise && parts[1] === target.dayId && new URLSearchParams(currentHash().split("?")[1]).get("date") === target.date &&
      Number(parts[2]) !== target.index && target.index >= 0) {
    go(`#/day/${target.dayId}/${target.index}?date=${target.date}`);
    return;
  }
  redrawAfterGlasses();
}

/**
 * What a long press on the glasses does now, without doing it. glassHold() carries out exactly this, and the
 * glasses' hint line names it ("[hold] done"), so the hint and the gesture can never disagree.
 * 1.1.2: a long press does what a single press did in 1.1.1; a single press now only flashes the hint.
 * - use:    rest day: use the shown saved workout today (as "Use today" on the Workouts page);
 * - done:   a set to do: tick it and start the rest (the tick button); a hold running for the selected
 *           side: end it now and tick the set;
 * - skip:   a rest running for the selected side: skip it (as its Stop button does);
 * - start:  a timed set: start its countdown (the ▶ Start button);
 * - next:   every set of this exercise done: go to the next exercise with sets to do;
 * - finish: every set of the day done: finish the gym.
 * Null when a long press does nothing (no workout, or the gym is already finished).
 */
function glassAction(now = Date.now()) {
  const pick = pickState();
  if (pick) return { kind: "use", pick };
  const target = glassTarget();
  if (target.index < 0) return null;
  const ctx = contextFor(target);
  const { log } = ctx;
  const sel = glass.snapshot.selection;
  let i = sel?.sessionId === ctx.session.id && sel.exerciseId === ctx.ex.id ? setIndexFor(log, sel) : log.sets.findIndex(s => !s.done);
  if (i < 0 || log.sets[i]?.done) i = log.sets.findIndex(s => !s.done);
  if (i < 0) {
    // This exercise is complete: move on, or finish the workout.
    const next = target.day.exercises.findIndex((ex, k) => k !== target.index && (() => {
      const l = ctx.session.exercises[ex.id];
      return !l || l.sets.some(s => !s.done);
    })());
    if (next >= 0) return { kind: "next", target: { ...target, index: next } };
    return glass.gymActive ? { kind: "finish" } : null;
  }
  const key = log.sets[i].side || "both";
  const live = liveTimer(key, now);
  if (live?.phase === "REST") return { kind: "skip", target, ctx, key };
  if (live?.phase !== "HOLD" && ctx.ex.seconds) return { kind: "start", target, ctx, i };
  return { kind: "done", target, ctx, i };
}

/** Long press on the glasses: do what glassAction() says (see there). */
function glassHold() {
  const action = glassAction();
  if (!action) return;
  switch (action.kind) {
    case "use": {
      const { target, choice } = action.pick;
      setDayPlan(sessionFor(target.date, target.dayId), { name: choice.name, savedName: choice.name, text: choice.text });
      glassFollowDay(target.dayId, target.date);
      redrawAfterGlasses();
      return;
    }
    case "next":
      selectTarget(action.target);
      phoneFollow(action.target);
      break;
    case "finish":
      stopAllTimers();
      glass.finish();
      redrawAfterGlasses();
      break;
    case "start":
      publishSelection(action.ctx, action.i);
      startHold(action.ctx, action.i);
      break;
    case "skip":
      stopTimer(action.key);
      publishSelection(action.ctx);
      phoneFollow(action.target);
      break;
    case "done":
      toggleSet(action.ctx, action.i);
      publishSelection(action.ctx);
      phoneFollow(action.target);
      break;
  }
  notifyGlasses();
}

/** The set index a selection points at: its side's setNumber-th set. */
function setIndexFor(log, sel) {
  let n = 0;
  for (let i = 0; i < log.sets.length; i++) {
    if ((log.sets[i].side ?? null) !== (sel.side ?? null)) continue;
    if (++n === sel.setNumber) return i;
  }
  return -1;
}

/** Swipe on the glasses: previous (-1) or next (+1) exercise; on a rest day, the previous or next saved workout. */
function glassSwipe(direction) {
  const pick = pickState(true);
  if (pick) {
    if (glassPickerDate === pick.target.date) glassPickIndex += direction;
    else { glassPickerDate = pick.target.date; glassPickIndex = 0; }
    notifyGlasses();
    return;
  }
  const target = glassTarget();
  if (target.index < 0) return;
  const index = Math.max(0, Math.min(target.day.exercises.length - 1, target.index + direction));
  if (index === target.index) return;
  const moved = { ...target, index };
  selectTarget(moved);
  phoneFollow(moved);
  notifyGlasses();
}

/** After a hold ends by itself, keep the glasses on the next set and redraw. */
function afterSetChange(ctx) {
  if (onSameExercise(ctx.session.id, ctx.ex.id)) publishSelection(ctx);
  notifyGlasses();
}

/** The panel texts for the glasses at time now; `flash` draws the hint flashing after a single press. */
function glassPanels(now, flash = false) {
  const snapshot = { ...glass.snapshot, gym: glass.gymToday, timers: glass.gymToday ? glass.snapshot.timers : [] };
  const pick = pickState();
  if (pick) {
    return workoutPanels(snapshot, now, { pick: { name: pick.choice.name, exercises: pick.choice.exercises.length,
      position: glassPickIndex + 1, total: pick.choices.length }, hint: "use", flash });
  }
  const target = glassTarget();
  if (target.index < 0) return ['', '', '', '', 'WORKOUT GLASS', ''];
  if (!snapshot.selection || splitSessionId(snapshot.selection.sessionId)[0] !== target.date) {
    selectTarget(target);
    snapshot.selection = glass.snapshot.selection;
  }
  const session = sessionFor(target.date, target.dayId);
  const allDone = target.day.exercises.every(ex => { const l = session.exercises[ex.id]; return l && l.sets.every(s => s.done); });
  return workoutPanels(snapshot, now, { allDone, hint: glassAction(now)?.kind ?? null, flash });
}

/** Select only today's exercise when restoring a workout. */
function restoreGlassSelection() {
  const sel = glass.snapshot.selection;
  const stale = sel && splitSessionId(sel.sessionId)[0] !== todayISO();
  if (!sel || stale) selectTarget(defaultTarget(todayISO(), todayDayId()));
  else {
    const target = glassTarget();
    if (target.index >= 0) selectTarget(target, -1);
  }
}

/**
 * Start the phone app. Returns the glasses interface for main.ts.
 * @param {{ store: import("../storage/store.ts").DeviceStore, glassStorage: { load(): unknown, save(s: object): void }, version: string,
 * hasFormVideo(name: string): boolean, playFormVideo(name: string): void }} options
 */
export async function startApp({ store: deviceStore, glassStorage, version, hasFormVideo: matchesVideo, playFormVideo: openVideo }) {
  store = deviceStore;
  hasFormVideo = matchesVideo;
  playFormVideo = openVideo;
  appVersion = version;
  watchAppearance();
  applySavedPrefs(store.data.prefs);
  program = parseProgram(store.data.programText);
  glass = new GlassPublisher(glassStorage);
  await glass.init();
  glass.subscribe(() => notifyGlasses());
  mountGymControls = glassControls(glass, stopAllTimers, () => { restoreGlassSelection(); notifyGlasses(); });
  restoreGlassSelection();
  window.addEventListener("hashchange", onNavigate);
  lastPath = currentHash().split("?")[0];
  route();
  return {
    panels: glassPanels,
    hold: glassHold,
    /** What a long press does now ("done", "skip", ...), or null: for the checks. */
    action: () => glassAction()?.kind ?? null,
    swipe: glassSwipe,
    /** Called after anything changes what the glasses show. */
    subscribe(fn) { glassListeners.add(fn); return () => glassListeners.delete(fn); },
    /** For the checks: the current target and snapshot. */
    debug: () => ({ target: glassTarget(), snapshot: structuredClone(glass.snapshot) }),
  };
}
