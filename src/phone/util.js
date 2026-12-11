import { DAYS } from "./parser.js";

export const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pad = (n) => String(n).padStart(2, "0");

export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const todayISO = () => iso(new Date());
const dayIndex = (d) => (d.getDay() + 6) % 7; // Monday = 0

export function mondayOf(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - dayIndex(d));
  return d;
}

// Display weeks run Sunday–Saturday; workout weekday IDs retain their existing order.
export function sundayOf(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

// The date of that weekday in the week containing `ref`.
export function dateForDay(dayId, ref = new Date()) {
  const d = mondayOf(ref);
  d.setDate(d.getDate() + DAYS.findIndex((x) => x.id === dayId));
  return iso(d);
}

export const fmtDate = (s, opts = { weekday: "short", day: "numeric", month: "short" }) => parseISO(s).toLocaleDateString(undefined, opts);
export const fmtTime = (secs) => (secs >= 60 ? `${Math.floor(secs / 60)}:${pad(Math.round(secs % 60))}` : `${Math.round(secs)}s`);
export const sideName = { L: "Left", R: "Right" };

// Settings. The original kept a copy in this browser's localStorage and synced config/prefs through its
// server; here config/prefs is saved on the phone by the store (store.setPrefs), which every caller of
// savePrefs() also calls, so savePrefs only has to keep the shape of the original calls.
export const prefs = { unit: "kg", rest: 90, viewUnit: null, painLimit: 3 };
export function savePrefs() {}

export const LB_PER_KG = 2.20462262;

/** Convert a weight between "kg" and "lb". Unknown or matching units return it unchanged. */
export function convertWeight(weight, from, to) {
  if (weight == null || !from || !to || from === to) return weight;
  return from === "kg" ? weight * LB_PER_KG : weight / LB_PER_KG;
}

/** The unit an exercise's log was recorded in. Logs from before per-exercise units use the default. */
export const logUnit = (log) => log?.unit || prefs.unit;

// "L 80kg × 8, L 80kg × 8, R 80kg × 7"
export function formatSets(sets, unit = prefs.unit) {
  return sets.filter((s) => s.done).map((s) => {
    const side = s.side ? `${s.side} ` : "";
    if (s.seconds && !s.reps) return `${side}${fmtTime(s.seconds)}`;
    if (s.reps == null && s.weight == null) return `${side}✓`;
    return `${side}${s.weight ? `${s.weight}${unit} × ` : ""}${s.reps ?? "?"}`;
  }).join(", ");
}

// An in-page confirmation (the artifact viewer blocks the browser's own confirm dialog).
/** The words to type before 'Delete all data' works (Settings). Matched ignoring case and extra spaces. */
export const ERASE_PHRASE = "DELETE ALL";
export function eraseConfirmed(typed) {
  return String(typed ?? "").trim().replace(/\s+/g, " ").toUpperCase() === ERASE_PHRASE;
}

export function askConfirm(message, okLabel = "Confirm") {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal";
    wrap.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-label="Confirm">
      <p>${h(message)}</p>
      <div class="row"><button class="btn" data-ok>${h(okLabel)}</button><button class="btn btn-ghost" data-cancel>Cancel</button></div>
    </div>`;
    const done = (value) => { wrap.remove(); document.removeEventListener("keydown", onKey); resolve(value); };
    const onKey = (e) => { if (e.key === "Escape") done(false); };
    wrap.addEventListener("click", (e) => {
      if (e.target.closest("[data-ok]")) done(true);
      else if (e.target.closest("[data-cancel]") || e.target === wrap) done(false);
    });
    document.addEventListener("keydown", onKey);
    document.body.append(wrap);
    wrap.querySelector("[data-ok]").focus();
  });
}
