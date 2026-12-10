import { plannedSets } from "./parser.js";
import { h, iso, todayISO, sundayOf, fmtDate } from "./util.js";

// The Week page's eight-week consistency calendar.
//
// Port note: the original drew each day as a hexagon of three rhombi, one per section of its program,
// and opened a dialog to choose one of the three workouts. Workout Glass has one program, so each
// day is one whole hexagon in the same colours, and tapping it opens that day's page directly.

const doneSets = log => (log?.sets || []).filter(s => s.done);
function dayTotals(session, day) {
  let done = 0, total = 0;
  for (const ex of day?.exercises ?? []) {
    const log = session?.exercises?.[ex.id];
    total += log ? log.sets.length : plannedSets(ex).length;
    done += log ? doneSets(log).length : 0;
  }
  if (session && !day?.exercises.length) {
    for (const log of Object.values(session.exercises ?? {})) { total += log.sets.length; done += doneSets(log).length; }
  }
  return { done, total };
}

const HEXAGON = "50,2 98,26 98,74 50,98 2,74 2,26";

export function weekCalendar({ store, program, planFor, ref = new Date() }) {
  const WEEKS = 8;
  const today = todayISO();
  const first = sundayOf(ref);
  first.setDate(first.getDate() - (WEEKS - 1) * 7);
  const byKey = store.data.sessions;
  // Rows run Sunday to Saturday; program.days is Monday first, so Sunday is index 6.
  const dayOrder = [6, 0, 1, 2, 3, 4, 5];
  const cells = () => {
    let html = "";
    for (let w = 0; w < WEEKS; w++) {
      const sunday = new Date(first);
      sunday.setDate(first.getDate() + w * 7);
      html += `<span class="heat-row-label">${h(fmtDate(iso(sunday), { day: "numeric", month: "short" }))}</span>`;
      dayOrder.forEach((i, column) => {
        const d = new Date(sunday);
        d.setDate(sunday.getDate() + column);
        const date = iso(d);
        const day = program.days[i];
        const session = byKey[`${date}_${day.id}`];
        const plan = planFor(day.id, date);
        const { done, total } = dayTotals(session, plan);
        const frac = total ? done / total : 0;
        const level = done === 0 ? 0 : frac < 0.34 ? 1 : frac < 0.67 ? 2 : frac < 1 ? 3 : 4;
        const rest = !plan.exercises.length && !session;
        const status = rest ? "Rest day" : date > today ? "Coming up" : `${done} of ${total} sets`;
        const label = `${fmtDate(date)} · ${plan.focus || plan.name}: ${status}`;
        html += `<a class="hex-day${date > today ? " future" : ""}${date === today ? " today" : ""}" href="#/day/${day.id}?date=${date}" data-heat-date="${date}" aria-label="${h(label)}">
          <svg viewBox="0 0 100 100" aria-hidden="true"><polygon class="hex-face l${level}${rest ? " rest" : ""}" points="${HEXAGON}"/><polygon class="hex-outline" points="${HEXAGON}"/></svg>
        </a>`;
      });
    }
    return html;
  };

  return { html: `    <section class="week-history" aria-label="Workout calendar">
      <p class="muted small">${WEEKS} weeks · Tap a day to open its workout.</p>
      <div class="heat-grid hex-grid">
        <span></span>${dayOrder.map(i => `<span class="heat-col-label">${h(program.days[i].name[0])}</span>`).join("")}
        ${cells()}
      </div>
      <div class="heat-legend small muted">
        <span>None</span><i class="heat l0"></i><i class="heat l1"></i><i class="heat l2"></i><i class="heat l3"></i><i class="heat l4"></i><span>All sets</span>
        <i class="heat rest"></i><span>Rest day</span>
      </div>
    </section>

`, bind() {} };
}
