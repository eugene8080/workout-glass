// Default exercise photos, matched by name. Each is a pair: the start and end of the movement.
// Photos: free-exercise-db (https://github.com/yuhonas/free-exercise-db), released into the public
// domain under the Unlicense; resized to 480 px. Exercises with no close match keep their drawn picture. A photo you add on an exercise's page wins.

// Nothing in the photo set shows these well enough.
const SKIP = /single.?leg squat|pistol|spanish|wall.?sit|\btke\b|terminal knee|warm-?up|drop squat|pogo|shuffle|balance|clamshell|step-?over|copenhagen/i;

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
  [/goblet/i, "goblet-squat"],
  [/back squat|barbell squat|front squat|high.?bar|low.?bar/i, "barbell-squat"],
  [/squat/i, "bodyweight-squat"],
];

/** The default photo pair for an exercise name, or null to keep the drawing. */
export function defaultPhoto(name) {
  if (!name || SKIP.test(name)) return null;
  const hit = RULES.find(([re]) => re.test(name));
  if (!hit) return null;
  return { start: `img/exercises/${hit[1]}-0.jpg`, end: `img/exercises/${hit[1]}-1.jpg` };
}
