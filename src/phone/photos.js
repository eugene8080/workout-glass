// Default exercise photo pairs from the app's bundled gallery.
// Upstream: https://github.com/yuhonas/free-exercise-db. See the upstream License & Attribution notes for the images.

// Nothing in the photo set shows these well enough.
const SKIP = /single.?leg squat|pistol|spanish|wall.?sit|\btke\b|terminal knee|warm.?up|drop squat|pogo|shuffle|balance|clamshell|step.?over|copenhagen/i;

// These variants require a different pose or piece of equipment than the bundled photos show.
const UNSUPPORTED = /\b(?:(?:trap|hex)\s*bar|sumo deadlift|front squat|hack squat|belt squat|cossack|(?:lateral|side|curtsy|reverse) lunges?)\b/;
const UNSUPPORTED_PRESS = /\b(?:(?:decline|smith machine|cable).*bench press|incline barbell (?:bench|press)|barbell incline (?:bench|press))\b/;

// First match wins, so the more specific patterns come first.
const RULES = [
  // Upper body, trunk and cardio machines: the starter program's push, pull and cardio days (tests/photos.test.ts).
  [/incline.*(press|bench)/i, "incline-dumbbell-press"],
  [/bench press/i, "barbell-bench-press-medium-grip"],
  [/overhead press|military press|shoulder press|\bohp\b/i, "standing-military-press"],
  [/push.?ups?\b|press.?ups?\b/i, "pushups"],
  [/lateral raise|side raise/i, "side-lateral-raise"],
  [/push.?downs?\b/i, "triceps-pushdown"],
  [/pull.?ups?\b|chin.?ups?\b/i, "pullups"],
  [/pull.?downs?\b/i, "wide-grip-lat-pulldown"],
  [/face.?pulls?\b/i, "face-pull"],
  [/rowing|rower|\berg\b/i, "rowing-stationary"],
  [/(dumbbell|\bdb\b|one.?arm|single.?arm|kettlebell|\bkb\b).*\brow\b/i, "one-arm-dumbbell-row"],
  [/bent.?over.*\brow\b|barbell row|pendlay/i, "bent-over-barbell-row"],
  [/side.?plank|side.?bridge/i, "side-bridge"],
  [/plank/i, "plank"],
  [/(single.?leg|\bsl\b).*(rdl|romanian|deadlift)/i, "kettlebell-one-legged-deadlift"],
  [/\brdl\b|romanian|stiff.?leg/i, "romanian-deadlift"],
  [/deadlift/i, "barbell-deadlift"],
  [/leg press/i, "leg-press"],
  [/nordic|glute.?ham/i, "natural-glute-ham-raise"],
  [/leg curl|hamstring curl/i, "lying-leg-curls"],
  // Any other curl is an arm curl (Nordic and leg curls are matched above).
  [/\bcurls?\b/i, "barbell-curl"],
  [/(single.?leg|\bsl\b).*extension/i, "single-leg-leg-extension"],
  [/leg extension|knee extension/i, "leg-extensions"],
  [/hip thrust/i, "barbell-hip-thrust"],
  [/(single.?leg|\bsl\b).*bridge/i, "single-leg-glute-bridge"],
  [/bridge/i, "butt-lift-bridge"],
  [/calf raise/i, "standing-dumbbell-calf-raise"],
  [/bulgarian|foot.?elevated/i, "split-squat-with-dumbbells"],
  [/split squat/i, "split-squats"],
  [/lunge/i, "dumbbell-lunges"],
  [/step.?(down|up)/i, "dumbbell-step-ups"],
  [/box jump/i, "front-box-jump"],
  [/depth jump/i, "linear-depth-jump"],
  [/countermovement|jump squat|vertical jump/i, "freehand-jump-squat"],
  [/lateral hop/i, "single-leg-lateral-hop"],
  [/\bhop\b/i, "single-leg-hop-progression"],
  [/lateral walk|monster walk|band walk/i, "monster-walk"],
  [/abduction/i, "side-leg-raises"],
  [/couch stretch/i, "intermediate-hip-flexor-and-quad-stretch"],
  [/hip flexor/i, "kneeling-hip-flexor"],
  [/quad.* stretch|quad stretch/i, "lying-prone-quadriceps"],
  [/foam roll.*(vastus lateralis|tfl|it band|lateral)/i, "iliotibial-tract-smr"],
  [/foam roll.*quad/i, "quadriceps-smr"],
  [/knee.to.wall|ankle mobility|calf stretch/i, "calf-stretch-hands-against-wall"],
  [/bike|cycl/i, "bicycling-stationary"],
  [/walk.?run|jog|\brun\b|running|incline walk/i, "jogging-treadmill"],
  [/\bgoblet squats?\b/i, "goblet-squat"],
  [/back squat|barbell squat|high.?bar|low.?bar/i, "barbell-squat"],
  [/squat/i, "bodyweight-squat"],
];

// Typo recovery only compares complete, known names and accepts one missing/extra letter
// or one swapped pair of neighboring letters. Equipment and other words must still match.
const SPELLING_TARGETS = [
  "leg press", "leg curl", "hamstring curl", "leg extension", "calf raise", "split squat",
  "bulgarian split squat", "romanian deadlift", "deadlift", "hip thrust", "glute bridge",
  "couch stretch", "box jump", "dumbbell step up",
  "back squat", "goblet squat", "bench press", "overhead press", "dumbbell row",
  "lat pulldown", "face pull", "side plank", "plank",
];

function normalizedName(name) {
  return name.normalize("NFKC").toLowerCase()
    .replace(/[\p{Dash_Punctuation}_]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\bdead lift(s?)\b/g, "deadlift$1")
    .replace(/\b(?:r d l|o h p)\b/g, (abbr) => abbr.replaceAll(" ", ""));
}

function oneLetterTypo(name, target) {
  const terms = name.split(" ");
  const expected = target.split(" ");
  if (terms.length !== expected.length) return false;
  const changed = terms.map((term, index) => term === expected[index] ? -1 : index).filter(index => index >= 0);
  if (changed.length !== 1) return false;
  let a = terms[changed[0]];
  let b = expected[changed[0]];
  if (a.length > b.length) [a, b] = [b, a];
  if (!/^[a-z]+$/.test(a) || !/^[a-z]+$/.test(b) || a.length < 3 || b.length - a.length > 1) return false;
  let first = 0;
  while (first < a.length && a[first] === b[first]) first++;
  if (a.length !== b.length) return a.slice(first) === b.slice(first + 1);
  return a[first] === b[first + 1] && a[first + 1] === b[first] && a.slice(first + 2) === b.slice(first + 2);
}

function eligibleName(name) {
  return name && !SKIP.test(name) && !UNSUPPORTED.test(name)
    && !UNSUPPORTED_PRESS.test(name)
    && !(/\b(?:dumbbells?|db)\b/.test(name) && /\bbench press\b/.test(name) && !/\bincline\b/.test(name));
}

/** The default photo pair for an exercise name, or null to keep the drawing. */
export function defaultPhoto(name) {
  if (typeof name !== "string") return null;
  // A coaching cue may still be in the name of a pasted exercise. Match the exercise portion.
  const label = normalizedName(name.split(",")[0]);
  if (!eligibleName(label)) return null;
  let hit = RULES.find(([pattern]) => pattern.test(label));
  if (!hit) {
    const candidates = SPELLING_TARGETS.filter(target => oneLetterTypo(label, target));
    if (candidates.length === 1) hit = RULES.find(([pattern]) => pattern.test(candidates[0]));
  }
  if (!hit) return null;
  return { start: `img/exercises/${hit[1]}-0.jpg`, end: `img/exercises/${hit[1]}-1.jpg` };
}
