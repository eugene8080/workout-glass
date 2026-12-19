import { canonicalName, exerciseCue } from "./exercise-aliases.js";
// Turns plain workout text into a program.
//
//   MONDAY - heavy quad                  day header (full or short day name)
//   - Leg press, 3s lowering: L 4x6-8, R 2x6-8 @ 80kg
//   - Hamstring curl: 3x10               plain sets
//   - Couch stretch: 2x45s each          per side, timed
//   - Foam roll quads: 2 min             single timed block
//   - Release work as Tuesday            copies matching exercises from Tuesday
//
// Lines before the first day header are kept as program notes.

export const DAYS = [
  { id: "mon", name: "Monday" },
  { id: "tue", name: "Tuesday" },
  { id: "wed", name: "Wednesday" },
  { id: "thu", name: "Thursday" },
  { id: "fri", name: "Friday" },
  { id: "sat", name: "Saturday" },
  { id: "sun", name: "Sunday" },
];

// Port note: the original app had three sections (each weekday in each of three tracks).
// Workout Glass has one program, so there is one set of weekday ids and ALL_DAYS is just DAYS.
export const ALL_DAYS = DAYS;

const DAY_PATTERN = /^(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b\s*[-–—:.]?\s*(.*)$/i;
const BULLET = /^(?:[-*•–]|\d+[.)])\s*/;
const TIME_UNIT = /^(s|sec|secs|second|seconds|m|min|mins|minute|minutes)$/i;
// Words after a comma that describe how to do the lift rather than name it.
const NOTE_WORDS = /\d|lowering|lockout|heavier|lighter|pause|tempo|slow|controlled|explosive|hold|squeeze|eccentric|box/i;

export function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function dayIdFor(word) {
  const w = word.slice(0, 3).toLowerCase();
  return DAYS.find((d) => d.id === w)?.id;
}

function capitalise(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

// "45s" -> 45, "2 min" -> 120, "15-20 min" -> 1200. Returns null for rep targets.
function parseSeconds(target) {
  const m = target.trim().match(/^(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*([a-z]+)$/i);
  if (!m || !TIME_UNIT.test(m[3])) return null;
  const value = parseFloat(m[2] ?? m[1]);
  return Math.round(/^m/i.test(m[3]) ? value * 60 : value);
}

function splitNameAndNote(text) {
  const comma = text.indexOf(",");
  if (comma === -1) return { name: text.trim(), note: "" };
  const tail = text.slice(comma + 1).trim();
  if (!NOTE_WORDS.test(tail)) return { name: text.trim(), note: "" };
  return { name: text.slice(0, comma).trim(), note: capitalise(tail) };
}

/**
 * Rest between sets, written with the sets (1.1.8): "r60", "r90s", "r2m", "r 1.5 min", "rest 60s", "rest 2 min" or
 * "60s rest". A number alone is seconds. "R 3x10" (right side) is not a rest: the number must not be followed by x.
 */
const REST = /(?:^|\s)(?:r|rest)\s*(\d+(?:\.\d+)?)\s*(s|secs?|seconds?|m|mins?|minutes?)?(?![\dx×.])(?=\s|$|[,;])|(?:^|\s)(\d+(?:\.\d+)?)\s*(s|secs?|m|mins?)\s+rest\b/i;
export const MAX_REST_SECONDS = 3600;

/** Seconds of rest written in a prescription, or null when it has none. */
export function parseRest(text) {
  const m = String(text ?? "").match(REST);
  if (!m) return null;
  const value = parseFloat(m[1] ?? m[3]);
  const unit = (m[2] ?? m[4] ?? "s").toLowerCase();
  const seconds = Math.round(unit.startsWith("m") ? value * 60 : value);
  return Number.isFinite(seconds) ? Math.min(MAX_REST_SECONDS, Math.max(0, seconds)) : null;
}

function parsePrescription(rx) {
  const out = {};
  let text = rx.trim();

  // The rest comes out first, so "3x10 r60" leaves "3x10" for the sets below.
  const rest = text.match(REST);
  if (rest) {
    out.rest = parseRest(rest[0]);
    text = text.replace(rest[0], " ").replace(/\s{2,}/g, " ").trim();
  }

  const weight = text.match(/@\s*(\d+(?:\.\d+)?)\s*(kg|kgs|lb|lbs)?/i);
  if (weight) {
    out.defaultWeight = parseFloat(weight[1]);
    if (weight[2]) out.defaultUnit = /^lb/i.test(weight[2]) ? "lb" : "kg";
    text = text.replace(weight[0], "").trim();
  }

  const each = /\b(?:each side|per side|each)\b|\/side\b/i;
  const isEach = each.test(text);
  text = text.replace(each, "").replace(/[,;]\s*$/, "").trim();

  const left = text.match(/\bL(?:eft)?\s*(\d+)\s*[x×]\s*([^,;]+)/i);
  const right = text.match(/\bR(?:ight)?\s*(\d+)\s*[x×]\s*([^,;]+)/i);
  if (left || right) {
    out.layout = "sides";
    out.L = left ? parseInt(left[1], 10) : 0;
    out.R = right ? parseInt(right[1], 10) : 0;
    out.target = (left ?? right)[2].trim();
  } else {
    const sets = text.match(/^(\d+)\s*[x×]\s*(.+)$/i);
    if (sets) {
      out.sets = parseInt(sets[1], 10);
      out.target = sets[2].trim();
    } else if (parseSeconds(text) !== null) {
      out.sets = 1;
      out.target = text;
    } else {
      return null;
    }
    out.layout = isEach ? "each" : "sets";
  }
  out.seconds = parseSeconds(out.target);
  return out;
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };

// Rewrites everyday wording into the short form the parser reads:
// "three times 10" / "3 sets of 10" / "10 reps x 3 sets" -> "3x10", "150 lb" / "at 60 kilos" -> "@ 150lb",
// "45 seconds" -> "45s".
export function normalizeRx(line) {
  let s = line.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b(?=\s*(?:times|sets?\b|x\b|×|by\b|reps?\b|rounds?\b))/gi, (w) => NUMBER_WORDS[w.toLowerCase()]);
  s = s.replace(/(\d+(?:\s*-\s*\d+)?)\s*reps?\s*(?:x|×|for|by)\s*(\d+)\s*(?:sets?|rounds?)\b/gi, (_, reps, sets) => `${sets}x${reps.replace(/\s+/g, "")}`);
  s = s.replace(/(\d+)\s*(?:times|sets?\s+of|sets?\s*(?:x|×)|rounds?\s+of|by)\s*(\d+(?:\s*-\s*\d+)?)(?:\s*reps?\b)?/gi, (_, sets, reps) => `${sets}x${reps.replace(/\s+/g, "")}`);
  s = s.replace(/(\d+)\s*sets?\s*,?\s*(?:of\s*)?(\d+(?:-\d+)?)\s*reps?\b/gi, "$1x$2");
  s = s.replace(/(\d+)\s*[x×]\s+(\d)/g, "$1x$2");
  s = s.replace(/(\d+)\s*(?:seconds|secs?)\b/gi, "$1s");
  s = s.replace(/(\d+)\s*(?:minutes|mins)\b/gi, "$1 min");
  s = s.replace(/(?:\s*(?:@|\bat\b|\bwith\b))?\s*(\d+(?:\.\d+)?)\s*(kgs?|kilos?|kilograms?|lbs?|pounds?)\b/gi,
    (_, n, u) => ` @ ${n}${/^k/i.test(u) ? "kg" : "lb"}`);
  return s.replace(/\s{2,}/g, " ").trim();
}

// Only infer sides from unambiguous movement names. Generic curls, presses, rows,
// etc. can be bilateral; their prescriptions must say "each" or give L/R counts.
// Keep this shared by saved programs and date-specific pasted workouts.
const ONE_SIDED = /\b(?:single[- ]?(?:leg|arm)|one[- ](?:leg|arm)|SL|split[- ]squats?)\b/i;

// Lines with no sets or time that are still plain tick-offs rather than lifts.
const TICK_ONLY = /stretch|roll|release|mobility|walk|bike|cycle|swim|run\b|jog|cardio|warm|cool|breath|yoga|foam|massage|sauna|rest\b/i;

function parseExercise(rawLine) {
  const [prescription, ...cues] = rawLine.split(/\s+\|\s+/);
  const line = normalizeRx(prescription);
  const colon = line.lastIndexOf(":");
  let namePart = line;
  let rx = null;
  if (colon !== -1) {
    rx = parsePrescription(line.slice(colon + 1));
    if (rx) namePart = line.slice(0, colon);
  }
  if (!rx) {
    // "Easy bike 20 min" or "Plank 3x30s" without a colon.
    const tail = line.match(/\s((?:L\s*\d+\s*[x×]|\d+\s*[x×]|\d+(?:-\d+)?\s*(?:s|sec|min)\b).*)$/i);
    if (tail) {
      rx = parsePrescription(tail[1]);
      if (rx) namePart = line.slice(0, tail.index);
    }
  }
  const { name: originalName, note: legacyNote } = splitNameAndNote(namePart.replace(/\s*[-–—:,]\s*$/, ""));
  const name = canonicalName(originalName);
  const notes = [...new Set([legacyNote, ...cues].filter(Boolean))];
  const defaultCue = exerciseCue(name);
  if (defaultCue && !notes.some(c => c.includes(defaultCue))) notes.push(defaultCue);
  const note = notes.join(" ");
  const base = { id: slugify(name), name, note, raw: rawLine };
  // Explicit L/R counts and "each" take precedence over name inference.
  const perSide = (x) => (ONE_SIDED.test(name) && x.layout === "sets" && !x.checklist ? { ...x, layout: "each" } : x);
  if (rx) return perSide({ ...base, ...rx });
  // No sets or time given: stretches and cardio become a single tick-off; anything else gets
  // three sets with weight and rep boxes to fill in.
  if (TICK_ONLY.test(name)) return { ...base, layout: "sets", sets: 1, target: "", seconds: null, checklist: true, noRx: true };
  return perSide({ ...base, layout: "sets", sets: 3, target: "", seconds: null, noRx: true });
}

// Section headers: a weekday ("MONDAY - heavy quad") schedules the workout on that day;
// "WORKOUT - upper body" saves one that isn't scheduled.
const WORKOUT_HEADER = /^(?:workout|session|routine)\b\s*[-–—:.]?\s*(.*)$/i;
const REF = /^(.*?)\s+(?:as|like|same as)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

function unwrapWorkoutFence(text) {
  const fenced = text.trim().match(/^```(?:text|plaintext)?[^\S\r\n]*\r?\n([\s\S]*?)\r?\n```$/i);
  return fenced && !/(?:^|\n)\s*```/.test(fenced[1]) ? fenced[1] : text;
}

const REPLY_TITLE = /^(?:(?:knee|elbow|shoulder)\s+)?workout\s*[-–—:]\s+(\S.*)$/i;

/** Read a single named AI reply without changing its exercise lines. */
export function namedWorkoutReply(text, { legacyBullet = false } = {}) {
  const [first, ...rest] = unwrapWorkoutFence(text).trim().split(/\r?\n/);
  const title = (legacyBullet ? first.replace(BULLET, "") : first).trim().match(REPLY_TITLE);
  if (!title || !rest.some(line => line.trim()) || rest.some(line => REPLY_TITLE.test(line.trim()) || /^\s*```/.test(line))) return null;
  return { name: capitalise(title[1].trim()), lines: rest.map(line => line.trimEnd()) };
}

/**
 * Splits program text into its notes and one section per workout, keeping each section's raw
 * lines so the Workouts page can edit one box at a time and join them back together.
 */
export function splitSections(text) {
  const notes = [];
  const sections = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const bulleted = BULLET.test(line);
    const day = !bulleted && line.match(DAY_PATTERN);
    const workout = !bulleted && !day && line.match(WORKOUT_HEADER);
    if (day || workout) {
      current = { dayId: day ? dayIdFor(day[1]) : null, name: capitalise((day ? day[2] : workout[1]).trim()), lines: [] };
      sections.push(current);
    } else if (!current) {
      if (line) notes.push(line.replace(BULLET, ""));
    } else {
      current.lines.push(raw.replace(/\s+$/, ""));
    }
  }
  for (const sec of sections) {
    while (sec.lines.length && !sec.lines[0].trim()) sec.lines.shift();
    while (sec.lines.length && !sec.lines[sec.lines.length - 1].trim()) sec.lines.pop();
    // Older editors saved a pasted workout heading as a bullet under the real workout.
    const pasted = namedWorkoutReply(sec.lines.join("\n"), { legacyBullet: true });
    if (pasted) {
      sec.lines = pasted.lines;
      if (!sec.name || sec.name === "New workout") sec.name = pasted.name;
    }
  }
  return { notes, sections };
}

export function sectionHeader(sec) {
  if (sec.dayId) {
    const header = ALL_DAYS.find((d) => d.id === sec.dayId).name.toUpperCase();
    return sec.name ? `${header} - ${sec.name}` : header;
  }
  return `WORKOUT - ${sec.name || "Untitled"}`;
}

// A line that would read as a new section header ("Sunday walk", "Workout finisher") is saved
// with a bullet so it stays an exercise (or a note) when the text is read back.
function guardLine(line) {
  const t = line.trim();
  return t && !BULLET.test(t) && (DAY_PATTERN.test(t) || WORKOUT_HEADER.test(t)) ? `- ${t}` : line;
}

export function joinSections(notes, sections) {
  const blocks = [];
  if (notes.length) blocks.push(notes.map(guardLine).join("\n"));
  for (const sec of sections) blocks.push([sectionHeader(sec), ...sec.lines.map(guardLine)].join("\n"));
  return blocks.join("\n\n") + "\n";
}

// Exercise lines of one workout. Returns exercises, with "X as Tuesday" lines left as
// { ref } placeholders for resolveRefs.
function parseLines(lines) {
  const out = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const bulleted = BULLET.test(line);
    const content = line.replace(BULLET, "").trim();
    if (!content) continue;
    const ref = content.match(REF);
    if (ref && !content.includes(":")) {
      out.push({ ref: { from: dayIdFor(ref[2]), keyword: ref[1], raw: content } });
      continue;
    }
    const ex = parseExercise(content);
    if (ex.noRx && !bulleted) {
      // Headings such as "Warm-up:" and full sentences of advice aren't exercises.
      if (/:$/.test(content)) continue;
      if (content.split(/\s+/).length >= 8 && /[.!]$/.test(content)) continue;
    }
    out.push(ex);
  }
  return out;
}

// Replace "Release work as Tuesday" with the matching exercises from the workout scheduled that day.
function resolveRefs(exercises, workoutOn, warnings, depth = 0) {
  return exercises.flatMap((ex) => {
    if (!ex.ref) return [ex];
    const source = workoutOn(ex.ref.from);
    const dayName = DAYS.find((d) => d.id === ex.ref.from).name;
    const words = ex.ref.keyword.toLowerCase().replace(/\b(work|the|same|all)\b/g, " ").split(/\s+/).filter(Boolean);
    const synonyms = words.flatMap((w) => (w.startsWith("release") ? ["release", "roll"] : [w]));
    const pool = source && depth < 3 ? resolveRefs(source.raw, workoutOn, [], depth + 1) : [];
    const copies = pool.filter((e) => synonyms.some((w) => e.name.toLowerCase().includes(w)));
    if (!copies.length) {
      warnings.push(`"${ex.ref.raw}": nothing on ${dayName} matched, so it is a single checklist item.`);
      return [parseExercise(ex.ref.raw)];
    }
    return copies.map((e) => ({ ...e, note: e.note || `Same as ${dayName}` }));
  });
}

/**
 * The whole program: notes, every saved workout, and the week (each day shows the workout
 * scheduled on it, or rest).
 */
export function parseProgram(text) {
  const warnings = [];
  const { notes, sections } = splitSections(text);
  const workouts = sections.map((sec, index) => ({
    index,
    dayId: sec.dayId,
    name: sec.name || (sec.dayId ? ALL_DAYS.find((d) => d.id === sec.dayId).name : "Workout"),
    text: sec.lines.join("\n"),
    raw: parseLines(sec.lines),
  }));
  const workoutOn = (dayId) => workouts.find((w) => w.dayId === dayId);
  for (const w of workouts) w.exercises = resolveRefs(w.raw, workoutOn, warnings);

  const allDays = ALL_DAYS.map((d) => {
    const w = workoutOn(d.id);
    const exercises = w?.exercises ?? [];
    const focus = (w && sections[w.index].name) || (exercises.length ? "" : "Rest");
    return { ...d, workout: w ?? null, focus, exercises };
  });
  for (const d of allDays) {
    const count = workouts.filter((w) => w.dayId === d.id).length;
    if (count > 1) warnings.push(`${count} workouts are scheduled on ${d.name}; only the first is used.`);
  }
  if (!workouts.some((w) => w.exercises.length)) warnings.push("No exercises found. Start each workout with a day name, e.g. \"MONDAY - legs\", or \"WORKOUT - name\".");
  return { notes, days: allDays, workouts, warnings };
}

/**
 * One workout pasted for a single day. Headers are optional: without one, every line is an
 * exercise, except a first line with no sets or time, which becomes the workout's name.
 */
export function parseWorkout(text, program) {
  const warnings = [];
  const reply = namedWorkoutReply(text, { legacyBullet: true });
  const { notes, sections } = splitSections(unwrapWorkoutFence(text));
  let name = reply?.name || sections[0]?.name || "";
  let lines = reply?.lines ?? (sections.length ? [...notes, ...sections.flatMap((s) => s.lines)] : notes);
  if (!name && lines.length) {
    // A first line becomes the workout's name only when it reads like one ("Leg day",
    // "Upper body session", "Warm-up:"), so "Deadlift three times 10" stays an exercise.
    const first = lines[0].trim();
    const looksLikeTitle = /:$/.test(first) || /\b(day|workout|session|plan|routine|program|week|circuit|(?:full|upper|lower)[ -]body)\b/i.test(first);
    if (!BULLET.test(first) && parseExercise(first).noRx && looksLikeTitle && lines.length > 1) {
      name = first.replace(/:$/, "");
      lines = lines.slice(1);
    }
  }
  const workoutOn = (dayId) => program?.workouts?.find((w) => w.dayId === dayId);
  const exercises = resolveRefs(parseLines(lines), workoutOn, warnings);
  if (!exercises.length) warnings.push("No exercises found. Put one exercise per line, e.g. \"Goblet squat: 3x10\".");
  return { name, exercises, warnings };
}

// The ordered list of sets to do. Sided work interleaves two left sets per right set.
export function plannedSets(ex) {
  if (ex.layout === "sides") {
    const out = [];
    let l = 0, r = 0;
    while (l < ex.L || r < ex.R) {
      for (let i = 0; i < 2 && l < ex.L; i++) out.push("L"), l++;
      if (r < ex.R) out.push("R"), r++;
    }
    return out;
  }
  if (ex.layout === "each") return Array.from({ length: ex.sets * 2 }, (_, i) => (i % 2 ? "R" : "L"));
  return Array.from({ length: ex.sets }, () => null);
}

export function describe(ex) {
  if (ex.checklist) return "Checklist";
  const t = ex.target;
  if (!t && ex.layout !== "sides") return `${ex.sets} sets${ex.layout === "each" ? " each side" : ""}`;
  if (ex.layout === "sides") return [["L", ex.L], ["R", ex.R]].filter(([, sets]) => sets > 0).map(([side, sets]) => `${side} ${sets} × ${t}`).join(" · ");
  const side = ex.layout === "each" ? " each side" : "";
  if (ex.sets === 1 && ex.seconds) return t + side;
  return `${ex.sets} × ${t}${side}`;
}

// Lowest number in a rep target: "6-8" -> 6, "12 steps" -> 12.
export function targetReps(ex) {
  const m = String(ex.target).match(/\d+/);
  return m && !ex.seconds ? parseInt(m[0], 10) : null;
}
