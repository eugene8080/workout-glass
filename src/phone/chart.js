// Small dependency-free SVG line chart with a crosshair tooltip.
import { h, fmtDate } from "./util.js";

const NS = "http://www.w3.org/2000/svg";

function niceStep(range, count) {
  const raw = range / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

function domain(values) {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (lo === hi) { lo -= lo ? Math.abs(lo) * 0.1 : 1; hi += hi ? Math.abs(hi) * 0.1 : 1; }
  const step = niceStep(hi - lo, 4);
  lo = Math.max(0, Math.floor(lo / step) * step);
  hi = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
  return { lo, hi, ticks };
}

const fmtNum = (v) => (Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1)).toLocaleString();

/**
 * series: [{ name, cls, points: [{ date: "YYYY-MM-DD", value }] }]
 * unit:   appended to values in the tooltip and table
 */
export function lineChart(container, { series, unit = "" }) {
  const width = Math.max(280, container.clientWidth);
  const height = 220;
  const m = { top: 14, right: 58, bottom: 28, left: 44 };
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const t = (d) => new Date(d).getTime();
  const t0 = t(dates[0]), t1 = t(dates[dates.length - 1]);
  const x = (d) => (t1 === t0 ? (m.left + width - m.right) / 2 : m.left + ((t(d) - t0) / (t1 - t0)) * (width - m.left - m.right));
  const { lo, hi, ticks } = domain(series.flatMap((s) => s.points.map((p) => p.value)));
  const y = (v) => m.top + (1 - (v - lo) / (hi - lo)) * (height - m.top - m.bottom);

  const grid = ticks.map((v) => `
    <line class="grid" x1="${m.left}" x2="${width - m.right}" y1="${y(v)}" y2="${y(v)}"/>
    <text class="axis" x="${m.left - 8}" y="${y(v)}" text-anchor="end" dominant-baseline="middle">${fmtNum(v)}</text>`).join("");

  const every = Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor((width - m.left - m.right) / 70))));
  const xLabels = dates.filter((_, i) => i % every === 0 || i === dates.length - 1)
    .filter((d, i, arr) => i === arr.length - 1 || x(arr[arr.length - 1]) - x(d) > 50)
    .map((d) => `<text class="axis" x="${x(d)}" y="${height - 8}" text-anchor="middle">${h(fmtDate(d, { day: "numeric", month: "short" }))}</text>`).join("");

  // Direct labels at each line's end, nudged apart if they collide.
  const ends = series.map((s) => ({ s, y: y(s.points[s.points.length - 1].value) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;

  const lines = series.map((s) => {
    const d = s.points.map((p, i) => `${i ? "L" : "M"}${x(p.date)} ${y(p.value)}`).join(" ");
    const dots = s.points.map((p) => `<circle class="dot" cx="${x(p.date)}" cy="${y(p.value)}" r="4"/>`).join("");
    return `<g class="series ${s.cls}"><path class="line" d="${d}"/>${dots}</g>`;
  }).join("");
  const labels = ends.map(({ s, y: ly }) => {
    const last = s.points[s.points.length - 1];
    return `<text class="direct" x="${x(last.date) + 10}" y="${ly}" dominant-baseline="middle">${h(s.name)}</text>`;
  }).join("");

  container.innerHTML = `
    ${series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i class="swatch ${s.cls}"></i>${h(s.name)}</span>`).join("")}</div>` : ""}
    <svg class="chart" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Line chart">
      ${grid}${xLabels}${lines}${labels}
      <line class="crosshair" y1="${m.top}" y2="${height - m.bottom}" visibility="hidden"/>
      <rect class="hit" x="${m.left - 10}" y="0" width="${width - m.left - m.right + 20}" height="${height}" fill="transparent"/>
    </svg>`;

  const svg = container.querySelector("svg");
  const cross = svg.querySelector(".crosshair");
  const tip = document.getElementById("tip");
  const move = (e) => {
    const rect = svg.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const date = dates.reduce((best, d) => (Math.abs(x(d) - px) < Math.abs(x(best) - px) ? d : best), dates[0]);
    cross.setAttribute("x1", x(date));
    cross.setAttribute("x2", x(date));
    cross.setAttribute("visibility", "visible");
    const rows = series.map((s) => {
      const p = s.points.find((q) => q.date === date);
      return p ? `<div><i class="swatch ${s.cls}"></i>${h(s.name)} <strong>${fmtNum(p.value)}${unit ? " " + h(unit) : ""}</strong></div>` : "";
    }).join("");
    tip.innerHTML = `<div class="tip-title">${h(fmtDate(date))}</div>${rows}`;
    showTip(e.clientX, rect.top + y(Math.max(...series.map((s) => s.points.find((q) => q.date === date)?.value ?? lo))));
  };
  const hide = () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", hide);
}

export function showTip(clientX, clientY) {
  const tip = document.getElementById("tip");
  tip.hidden = false;
  const w = tip.offsetWidth, hgt = tip.offsetHeight;
  const left = Math.min(window.innerWidth - w - 8, Math.max(8, clientX - w / 2));
  const top = clientY - hgt - 14 < 8 ? clientY + 18 : clientY - hgt - 14;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

export function dataTable({ series, unit, fmt = fmtNum }) {
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort().reverse();
  return `<table class="data-table">
    <thead><tr><th>Date</th>${series.map((s) => `<th>${h(s.name)}${unit ? ` (${h(unit)})` : ""}</th>`).join("")}</tr></thead>
    <tbody>${dates.map((d) => `<tr><td>${h(fmtDate(d))}</td>${series.map((s) => {
      const p = s.points.find((q) => q.date === d);
      return `<td>${p ? fmt(p.value) : "–"}</td>`;
    }).join("")}</tr>`).join("")}</tbody></table>`;
}

/**
 * Several series on one time axis (the "All lifts" chart). Each series:
 * { id, name, color (CSS color), dashed?, points: [{ date, value }] }.
 * Lines connect each series' own points; values are labelled on the points where they fit.
 */
/**
 * Options: fmt formats values on points and the axis; tipFmt(point) formats a tooltip value;
 * reference draws a stronger gridline at that value (e.g. 1 on a rebased chart).
 */
export function multiLineChart(container, { series, unit = "", showValues = true, height = 300, fmt = fmtNum, tipFmt = null, reference = null }) {
  const all = series.flatMap((s) => s.points);
  if (!all.length) {
    container.innerHTML = `<p class="muted small chart-empty">Nothing logged for this selection yet.</p>`;
    return;
  }
  const width = Math.max(300, container.clientWidth);
  const m = { top: 18, right: 18, bottom: 30, left: 44 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;
  const day = 864e5;
  const t = (d) => new Date(`${d}T12:00:00`).getTime();
  const dates = [...new Set(all.map((p) => p.date))].sort();
  let t0 = t(dates[0]);
  let t1 = t(dates[dates.length - 1]);
  if (t1 - t0 < 6 * day) { t0 -= 3 * day; t1 += 3 * day; }
  const x = (d) => m.left + ((t(d) - t0) / (t1 - t0)) * plotW;
  const { lo, hi, ticks } = domain(all.map((p) => p.value));
  const y = (v) => m.top + (1 - (v - lo) / (hi - lo)) * plotH;

  // Date ticks: month starts over long spans, weeks over short ones.
  const spanDays = (t1 - t0) / day;
  const xticks = [];
  const cursor = new Date(t0);
  if (spanDays > 75) {
    cursor.setDate(1);
    cursor.setMonth(cursor.getMonth() + 1);
    for (; cursor.getTime() <= t1; cursor.setMonth(cursor.getMonth() + 1)) xticks.push(new Date(cursor));
  } else {
    for (; cursor.getTime() <= t1; cursor.setDate(cursor.getDate() + 7)) xticks.push(new Date(cursor));
  }
  const tickIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  let lastX = -Infinity;
  const xgrid = xticks.map((d) => {
    const iso = tickIso(d);
    const px = x(iso);
    const label = spanDays > 75
      ? d.toLocaleDateString(undefined, d.getMonth() === 0 ? { month: "short", year: "numeric" } : { month: "short" })
      : fmtDate(iso, { day: "numeric", month: "short" });
    const show = px - lastX >= 56 && px <= width - 20;
    if (show) lastX = px;
    return `<line class="grid grid-x" x1="${px}" x2="${px}" y1="${m.top}" y2="${height - m.bottom}"/>
      ${show ? `<text class="axis" x="${px}" y="${height - 10}" text-anchor="middle">${h(label)}</text>` : ""}`;
  }).join("");

  const ygrid = ticks.map((v) => `
    <line class="grid" x1="${m.left}" x2="${width - m.right}" y1="${y(v)}" y2="${y(v)}"/>
    <text class="axis" x="${m.left - 8}" y="${y(v)}" text-anchor="end" dominant-baseline="middle">${fmt(v)}</text>`).join("") +
    (reference != null && reference >= lo && reference <= hi ? `<line class="grid grid-ref" x1="${m.left}" x2="${width - m.right}" y1="${y(reference)}" y2="${y(reference)}"/>` : "");

  // Closely packed workouts get small plain dots, so the line doesn't read as dashed.
  const dense = plotW / Math.max(1, dates.length) < 18;
  const lines = series.map((s) => {
    const pts = [...s.points].sort((a, b) => (a.date < b.date ? -1 : 1));
    const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
    const dots = pts.map((p, i) => {
      const last = i === pts.length - 1;
      return `<circle class="dot${last ? " last" : ""}" cx="${x(p.date)}" cy="${y(p.value)}" r="${last ? 4 : dense ? 2.2 : 3}"/>`;
    }).join("");
    return `<g class="mseries${s.dashed ? " dashed" : ""}${s.dotted ? " dotted" : ""}" style="--c:${s.color}"><path class="line" d="${d}"/>${dots}</g>`;
  }).join("");

  // Value labels: newest point of each series first, then the rest newest to oldest;
  // a label that would overlap one already placed tries below its point, else is skipped.
  let labels = "";
  if (showValues) {
    const placed = [];
    const fits = (b) => b.x0 >= m.left - 4 && b.x1 <= width && b.y0 >= 0 && b.y1 <= height - m.bottom + 4 &&
      !placed.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const candidates = [];
    for (const s of series) {
      const pts = [...s.points].sort((a, b) => (a.date < b.date ? 1 : -1));
      pts.forEach((p, i) => candidates.push({ s, p, rank: i === 0 ? 0 : 1 + i }));
    }
    candidates.sort((a, b) => a.rank - b.rank);
    for (const { p } of candidates) {
      const text = fmt(p.value);
      const w = text.length * 6.6 + 4;
      const px = x(p.date);
      const py = y(p.value);
      for (const dy of [-9, 15]) {
        const box = { x0: px - w / 2, x1: px + w / 2, y0: py + dy - 10, y1: py + dy + 2 };
        if (fits(box)) {
          placed.push(box);
          labels += `<text class="vlabel" x="${px}" y="${py + dy}" text-anchor="middle">${h(text)}</text>`;
          break;
        }
      }
    }
  }

  container.innerHTML = `
    <svg class="chart" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Line chart of ${series.map((s) => h(s.name)).join(", ")}">
      ${xgrid}${ygrid}${lines}${labels}
      <line class="crosshair" y1="${m.top}" y2="${height - m.bottom}" visibility="hidden"/>
      <rect class="hit" x="${m.left - 10}" y="0" width="${plotW + 20}" height="${height}" fill="transparent"/>
    </svg>`;

  const svg = container.querySelector("svg");
  const cross = svg.querySelector(".crosshair");
  const tip = document.getElementById("tip");
  const move = (e) => {
    const rect = svg.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const date = dates.reduce((best, d) => (Math.abs(x(d) - px) < Math.abs(x(best) - px) ? d : best), dates[0]);
    cross.setAttribute("x1", x(date));
    cross.setAttribute("x2", x(date));
    cross.setAttribute("visibility", "visible");
    const rows = series.map((s) => {
      const p = s.points.find((q) => q.date === date);
      return p ? `<div><i class="swatch${s.dashed ? " swatch-dashed" : s.dotted ? " swatch-dotted" : ""}" style="--c:${s.color};background:${s.color}"></i>${h(s.name)} <strong>${tipFmt ? h(tipFmt(p, s)) : `${fmt(p.value)}${unit ? " " + h(unit) : ""}`}</strong></div>` : "";
    }).join("");
    tip.innerHTML = `<div class="tip-title">${h(fmtDate(date))}</div>${rows}`;
    const top = Math.min(...series.flatMap((s) => s.points.filter((q) => q.date === date).map((q) => y(q.value))));
    showTip(e.clientX, rect.top + top);
  };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; });
}
