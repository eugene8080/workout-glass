import { canonicalId } from "./exercise-aliases.js";
import { liftSeries } from "./lift-series.js";
// The Progress dashboard: all lifts, left/right balance and history.
import { h, iso, todayISO, mondayOf, fmtDate, prefs, savePrefs, formatSets, parseISO, askConfirm, convertWeight, logUnit } from "./util.js";
import { multiLineChart, dataTable } from "./chart.js";
import { deviceGet, deviceSet } from "./device.js";

const e1rm = (w, r) => (r > 1 ? w * (1 + r / 30) : w); // Epley estimate
const doneSets = (log) => (log?.sets ?? []).filter((s) => s.done);

// Every weight on this page is shown in one unit, whatever each exercise was logged in.
const viewUnit = () => prefs.viewUnit || prefs.unit;

// Everything logged for each exercise: { id, name, sided, weighted, reps, timed, byDate: { date: sets[] } }
function collectExercises(sessions) {
  const out = {};
  const to = viewUnit();
  for (const s of sessions) {
    for (const [id, log] of Object.entries(s.exercises ?? {})) {
      const from = logUnit(log);
      // Distances (logged in cm) stay as they are and aren't lifts.
      const cm = from === "cm";
      const sets = doneSets(log).map((x) => ({ ...x, weight: cm ? x.weight : convertWeight(x.weight, from, to) }));
      if (!sets.length) continue;
      const ex = (out[id] ??= { id, name: log.name ?? id, byDate: {}, sided: false, weighted: false, distance: false, repsLogged: false, timed: false });
      (ex.byDate[s.date] ??= []).push(...sets);
      ex.sided ||= sets.some((x) => x.side);
      if (cm) ex.distance ||= sets.some((x) => x.weight > 0);
      else ex.weighted ||= sets.some((x) => x.weight > 0);
      ex.repsLogged ||= sets.some((x) => x.reps > 0);
      ex.timed ||= sets.some((x) => x.seconds > 0 && !x.reps);
    }
  }
  return Object.values(out);
}

// "All lifts" chart settings, remembered on this device (device.js; the original used localStorage).
const LIFTS_KEY = "liftsChart";
const liftDefaults = { selected: null, metric: "top", side: "all", range: "all", scale: "actual", values: true, bodyWeight: true };
const liftState = { ...liftDefaults };
const saveLiftState = () => { deviceSet(LIFTS_KEY, { ...liftState }); };
// Read once per page draw: device settings load after this module is imported.
function loadLiftState() {
  const saved = deviceGet(LIFTS_KEY);
  Object.assign(liftState, liftDefaults, saved && typeof saved === "object" ? saved : {});
}
const PALETTE_SIZE = 8;
const RANGES = { "1m": 31, "3m": 92, "6m": 183, all: null };
const BW = "__bodyweight";

// Body weight entries are stored as sessions with id "<date>_body".
function bodyWeightPoints(store) {
  return Object.values(store.data.sessions)
    .filter((s) => s.dayId === "body" && s.bodyWeight > 0)
    .map((s) => ({ date: s.date, value: convertWeight(s.bodyWeight, s.unit || prefs.unit, viewUnit()) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function renderProgress(root, { store, program, planFor, rerender }) {
  loadLiftState();
  const sessions = Object.values(store.data.sessions)
    .filter((s) => Object.values(s.exercises ?? {}).some((l) => doneSets(l).length))
    .sort((a, b) => (a.date === b.date ? (a.updatedAt ?? 0) - (b.updatedAt ?? 0) : a.date < b.date ? -1 : 1));

  if (!sessions.length) {
    root.innerHTML = `
      <header class="page-head"><h1>Progress</h1></header>
      <div class="empty">
        <p><strong>Nothing logged yet.</strong></p>
        <p class="muted">Open today's workout and tick off your first set. Your charts and history build up here as you train.</p>
        <a class="btn" href="#/">Go to this week</a>
      </div>`;
    return;
  }

  // ---- headline numbers
  const weekStart = iso(mondayOf(new Date()));
  const thisWeek = sessions.filter((s) => s.date >= weekStart);
  const setsThisWeek = thisWeek.reduce((a, s) => a + Object.values(s.exercises).reduce((b, l) => b + doneSets(l).length, 0), 0);
  const trainingDays = program.days.filter((d) => d.exercises.length).length;
  const weeksActive = new Set(sessions.map((s) => iso(mondayOf(parseISO(s.date)))));
  let streak = 0;
  for (let d = mondayOf(new Date()); weeksActive.has(iso(d)) || (streak === 0 && iso(d) === weekStart); d.setDate(d.getDate() - 7)) {
    if (weeksActive.has(iso(d))) streak++;
    else if (iso(d) !== weekStart) break;
  }

  // ---- exercises with data
  const exercises = collectExercises(sessions)
    .sort((a, b) => Number(b.weighted) - Number(a.weighted) || Object.keys(b.byDate).length - Object.keys(a.byDate).length);
  // ---- all lifts: one line per weighted exercise, colours fixed per exercise
  const lifts = exercises.filter((e) => e.weighted)
    .map((e) => ({ ...e, first: Object.keys(e.byDate).sort()[0] }))
    .sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : a.name.localeCompare(b.name)));
  if (Array.isArray(liftState.selected)) liftState.selected = [...new Set(liftState.selected.map(canonicalId))];
  if (!Array.isArray(liftState.selected) || (liftState.selected.length > 0 && !liftState.selected.some((id) => lifts.some((l) => l.id === id)))) {
    liftState.selected = [...lifts].sort((a, b) => Object.keys(b.byDate).length - Object.keys(a.byDate).length).slice(0, 4).map((l) => l.id);
  }
  const bodyWeight = bodyWeightPoints(store);
  const lastBw = bodyWeight[bodyWeight.length - 1];

  // ---- left/right balance
  const balance = collectExercises(sessions).filter((e) => e.sided && e.weighted).map((e) => {
    const ratios = Object.keys(e.byDate).sort().map((date) => {
      const sets = e.byDate[date];
      const best = (side) => Math.max(0, ...sets.filter((s) => s.side === side && s.weight).map((s) => e1rm(s.weight, s.reps || 1)));
      const L = best("L"), R = best("R");
      return L && R ? { date, L, R } : null;
    }).filter(Boolean);
    return ratios.length ? { name: e.name, first: ratios[0], last: ratios[ratios.length - 1] } : null;
  }).filter(Boolean);

  const balanceRows = balance.map(({ name, first, last }) => {
    const weaker = last.L <= last.R ? "Left" : "Right";
    const pct = Math.round((Math.min(last.L, last.R) / Math.max(last.L, last.R)) * 100);
    const firstPct = Math.round((Math.min(first.L, first.R) / Math.max(first.L, first.R)) * 100);
    const change = first.date !== last.date ? ` <span class="muted">(was ${firstPct}% on ${h(fmtDate(first.date, { day: "numeric", month: "short" }))})</span>` : "";
    const text = pct >= 100 ? "Even" : `${weaker} is ${pct}% of ${weaker === "Left" ? "right" : "left"}`;
    return `<div class="balance-row">
      <div class="balance-head"><strong>${h(name)}</strong><span>${text}${change}</span></div>
      <div class="balance-bar" role="img" aria-label="${h(text)}">
        <span class="balance-fill" style="width:${Math.min(100, pct)}%"></span>
        <span class="balance-target" style="left:90%" title="90% target"></span>
      </div>
      <div class="balance-sub muted">Est. 1-rep max · Left ${Math.round(last.L)} ${viewUnit()} · Right ${Math.round(last.R)} ${viewUnit()}</div>
    </div>`;
  }).join("");

  // ---- history
  const history = [...sessions].reverse().map((s) => {
    const day = planFor(s.dayId, s.date);
    const logs = Object.values(s.exercises).filter((l) => doneSets(l).length);
    const count = logs.reduce((a, l) => a + doneSets(l).length, 0);
    return `<details class="history-item">
      <summary><span>${h(fmtDate(s.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }))}</span><span class="muted">${h(day?.focus || day?.name || s.dayId)} · ${count} ${count === 1 ? "set" : "sets"}</span></summary>
      <ul>${logs.map((l) => `<li><strong>${h(l.name)}</strong><br><span class="muted">${h(formatSets(l.sets, logUnit(l)))}</span></li>`).join("")}</ul>
      <div class="row"><a class="btn btn-ghost btn-small" href="#/day/${s.dayId}?date=${s.date}">Open</a>
      <button class="btn btn-ghost btn-small" data-delete="${h(s.id)}">Delete</button></div>
    </details>`;
  }).join("");

  root.innerHTML = `
    <header class="page-head progress-head">
      <h1>Progress</h1>
      <div class="unit-row">
        <span class="small muted" id="view-unit-label">Show weights in</span>
        <div class="segmented" role="group" aria-labelledby="view-unit-label">
          ${["kg", "lb"].map((u) => `<button data-view-unit="${u}" aria-pressed="${u === viewUnit()}">${u === "kg" ? "kg" : "lbs"}</button>`).join("")}
        </div>
      </div>
    </header>
    <div class="stats">
      <div class="stat"><span class="stat-value">${thisWeek.length}<small> / ${trainingDays}</small></span><span class="stat-label">Workouts this week</span></div>
      <div class="stat"><span class="stat-value">${setsThisWeek}</span><span class="stat-label">Sets this week</span></div>
      <div class="stat"><span class="stat-value">${streak}</span><span class="stat-label">Week streak</span></div>
      <div class="stat"><span class="stat-value">${sessions.length}</span><span class="stat-label">Total workouts</span></div>
    </div>

    <section class="card">
      <h2>All lifts</h2>
      <p class="muted small" id="lift-caption"></p>
      ${lifts.length ? `<div class="row"><button class="btn btn-ghost btn-small" id="lift-select-all">Select all</button><button class="btn btn-ghost btn-small" id="lift-select-lines">2+ Dates</button><button class="btn btn-ghost btn-small" id="lift-select-none">None</button></div><div class="chips" id="lift-chips" role="group" aria-label="Exercises on the chart"></div>
      <div class="filters lift-filters">
        <div class="segmented" id="lift-scale" role="group" aria-label="Scale"></div>
        <div class="segmented" id="lift-metric" role="group" aria-label="Measure"></div>
        <div class="segmented" id="lift-side" role="group" aria-label="Side"></div>
        <div class="segmented" id="lift-range" role="group" aria-label="Time range"></div>
        <label class="check-label"><input type="checkbox" id="lift-values"${liftState.values ? " checked" : ""}> Values</label>
      </div>
      <div id="lift-chart" class="chart-wrap"></div>` : `<p class="muted small">Log a weight on any exercise and it appears here.</p>`}
      <form class="bw-form" id="bw-form">
        <label for="bw-input">Body weight today</label>
        <span class="field"><input id="bw-input" type="number" inputmode="decimal" step="0.1" min="0" placeholder="–"><span>${viewUnit()}</span></span>
        <button class="btn btn-small" type="submit">Save</button>
        ${lastBw ? `<span class="muted small">Last: ${Math.round(lastBw.value * 10) / 10} ${viewUnit()} on ${h(fmtDate(lastBw.date, { day: "numeric", month: "short" }))}</span>` : ""}
      </form>
      ${lifts.length ? `<details class="table-toggle"><summary>Show as table</summary><div id="lift-table"></div></details>` : ""}
    </section>

    ${balance.length ? `<section class="card">
      <h2>Left vs right</h2>
      <p class="muted small">Based on your best set per side in the latest session. The mark shows 90%, a common point to go back to even sets.</p>
      ${balanceRows}
    </section>` : ""}

    <section class="card">
      <h2>History</h2>
      ${history}
    </section>`;

  const liftColors = new Map(lifts.map((l, i) => [l.id, i < PALETTE_SIZE ? `var(--cat-${i + 1})` : `hsl(${Math.round((i * 137.508) % 360)} 60% 55%)`]));
  const drawLifts = () => {
    const chartEl = root.querySelector("#lift-chart");
    if (!chartEl) return;
    const unit = viewUnit();
    const cutoff = RANGES[liftState.range] ? new Date(Date.now() - RANGES[liftState.range] * 864e5).toISOString().slice(0, 10) : "";
    const selected = new Set(liftState.selected);
    const series = lifts.filter(l => selected.has(l.id)).flatMap(l => liftSeries(l, {
      side: liftState.side, metric: liftState.metric, cutoff, color: liftColors.get(l.id),
    }));
    if (liftState.bodyWeight && bodyWeight.length) {
      series.push({ id: BW, name: "Body weight", color: "var(--ink-2)", dashed: true, points: bodyWeight.filter((p) => p.date >= cutoff).map((p) => ({ ...p, value: Math.round(p.value * 10) / 10 })) });
    }
    // Relative: divide each line by its first value in the range, so light and heavy lifts
    // share one scale and 1.25 means 25% above where that lift started.
    const relative = liftState.scale === "relative";
    if (relative) {
      for (const s of series) {
        const base = s.points[0]?.value;
        s.points = s.points.map((p) => ({ ...p, weight: p.value, value: base ? Math.round((p.value / base) * 1000) / 1000 : 1 }));
      }
    }
    const unitName = unit === "kg" ? "kg" : "lbs";
    const metricLabel = liftState.metric === "e1rm" ? "estimated 1-rep max" : "heaviest set";
    const rangeLabel = liftState.range === "all" ? "its first logged workout" : "its first workout in this range";
    root.querySelector("#lift-caption").textContent = relative
      ? `Each line is one exercise's ${metricLabel}, divided by ${rangeLabel}: 1 is where it started, 1.25 is 25% heavier. Tap a name to show or hide it.`
      : `Each line is one exercise's ${metricLabel} per workout, in ${unitName}. Tap a name to show or hide it.`;
    root.querySelector("#lift-caption").textContent += " Left: solid. Right: dotted, in the same colour. 2+ Dates uses the current date range and side filter.";
    root.querySelector("#lift-chips").innerHTML = lifts.map((l) => `
      <button class="chip" data-lift="${h(l.id)}" aria-pressed="${selected.has(l.id)}" style="--c:${liftColors.get(l.id)}"><i class="swatch"></i>${h(l.name)}</button>`).join("") +
      (bodyWeight.length ? `<button class="chip" data-lift="${BW}" aria-pressed="${liftState.bodyWeight}" style="--c:var(--ink-2)"><i class="swatch swatch-dashed"></i>Body weight</button>` : "");
    const seg = (id, options, current) => {
      root.querySelector(id).innerHTML = options.map(([k, label]) => `<button data-k="${k}" aria-pressed="${k === current}">${label}</button>`).join("");
    };
    seg("#lift-metric", [["top", "Heaviest set"], ["e1rm", "Est. 1-rep max"]], liftState.metric);
    seg("#lift-side", [["all", "Both sides"], ["L", "Left"], ["R", "Right"]], liftState.side);
    seg("#lift-range", [["1m", "1M"], ["3m", "3M"], ["6m", "6M"], ["all", "All"]], liftState.range);
    seg("#lift-scale", [["actual", "Actual weight"], ["relative", "Relative (start = 1)"]], liftState.scale);
    const ratio = (v) => v.toFixed(2);
    const weightText = (w) => `${Math.round(w * 10) / 10} ${unit}`;
    multiLineChart(chartEl, relative
      ? { series, unit: "", showValues: liftState.values, fmt: ratio, reference: 1, tipFmt: (p) => `${ratio(p.value)}× · ${weightText(p.weight)}` }
      : { series, unit, showValues: liftState.values });
    root.querySelector("#lift-table").innerHTML = series.length
      ? dataTable(relative ? { series, unit: "× start", fmt: ratio } : { series, unit })
      : "";
  };

  if (lifts.length) {
    drawLifts();
    root.querySelector("#lift-select-lines").addEventListener("click", () => {
      const cutoff = RANGES[liftState.range] ? new Date(Date.now() - RANGES[liftState.range] * 864e5).toISOString().slice(0, 10) : "";
      liftState.selected = lifts.filter(l => liftSeries(l, { side: liftState.side, metric: liftState.metric, cutoff }).some(s => s.points.length > 1)).map(l => l.id);
      liftState.bodyWeight = bodyWeight.filter(p => p.date >= cutoff).length > 1;
      saveLiftState();
      drawLifts();
    });
    root.querySelector("#lift-select-none").addEventListener("click", () => {
      liftState.selected = [];
      liftState.bodyWeight = false;
      saveLiftState();
      drawLifts();
    });
    root.querySelector("#lift-select-all").addEventListener("click", () => {
      liftState.selected = lifts.map(l => l.id);
      liftState.bodyWeight = true;
      saveLiftState();
      drawLifts();
    });
    root.querySelector("#lift-chips").addEventListener("click", (e) => {
      const id = e.target.closest("[data-lift]")?.dataset.lift;
      if (!id) return;
      if (id === BW) liftState.bodyWeight = !liftState.bodyWeight;
      else if (liftState.selected.includes(id)) liftState.selected = liftState.selected.filter((x) => x !== id);
      else liftState.selected = [...liftState.selected, id];
      saveLiftState();
      drawLifts();
    });
    for (const [id, key] of [["#lift-scale", "scale"], ["#lift-metric", "metric"], ["#lift-side", "side"], ["#lift-range", "range"]]) {
      root.querySelector(id).addEventListener("click", (e) => {
        const k = e.target.closest("[data-k]")?.dataset.k;
        if (!k) return;
        liftState[key] = k;
        saveLiftState();
        drawLifts();
      });
    }
    root.querySelector("#lift-values").addEventListener("change", (e) => {
      liftState.values = e.target.checked;
      saveLiftState();
      drawLifts();
    });
  }

  root.querySelector("#bw-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const value = Number(root.querySelector("#bw-input").value);
    if (!(value > 0)) return;
    const date = todayISO();
    await store.saveSession({ id: `${date}_body`, date, dayId: "body", bodyWeight: value, unit: viewUnit(), exercises: {}, updatedAt: Date.now() });
    liftState.bodyWeight = true;
    saveLiftState();
    rerender();
  });

  if (lifts.length) {
    let resizeT;
    const onResize = () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => {
        if (!root.isConnected) return window.removeEventListener("resize", onResize);
        drawLifts();
      }, 150);
    };
    window.addEventListener("resize", onResize);
  }

  root.addEventListener("click", async (e) => {
    const unit = e.target.closest("[data-view-unit]")?.dataset.viewUnit;
    if (unit && unit !== viewUnit()) {
      prefs.viewUnit = unit;
      savePrefs();
      store.setPrefs(prefs).catch(() => {});
      rerender();
      return;
    }
    const id = e.target.closest("[data-delete]")?.dataset.delete;
    if (!id || !(await askConfirm("Delete this workout from your history?", "Delete"))) return;
    await store.deleteSession(id);
    rerender();
  });
}
