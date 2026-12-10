// Exercise naming: one canonical name per exercise, with the other spellings that mean the same thing.
// The parser stores every exercise under its canonical name, so logs, charts and "last time" stay together
// when a workout is written a little differently ("SL leg press" and "Single-leg leg press").
//
// Port note: the original app's table held its owner's own naming decisions and a one-off
// clean-up of one logged day. Workout Glass keeps the mechanism with a short table of common gym
// spellings. Never infer that two exercises are the same from the weight lifted; add a row here instead.
export const EXERCISE_GROUPS = [
  ["SL leg press", ["Single leg press", "SL leg press", "Single-leg leg press", "One-leg leg press"]],
  ["SL hamstring curl", ["SL hamstring curl", "Single-leg hamstring curl", "Single-leg leg curl"]],
  ["Romanian deadlift", ["RDL", "Romanian deadlift", "Barbell RDL"]],
  ["Overhead press", ["OHP", "Overhead press", "Military press"]],
  ["Wall sit", ["Wall sit", "Wall-sit", "Wall sits"]],
  ["Couch quad stretch", ["Couch stretch", "Couch quad stretch"]],
  ["Quad foam roll", ["Foam roll quads", "Quad foam roll"]],
  ["Cardio", ["Bike, swim or incline walk"]],
];
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const names = new Map(EXERCISE_GROUPS.flatMap(([name, aliases]) => [name, ...aliases].map(a => [a.toLowerCase(), name])));
const ids = new Map(EXERCISE_GROUPS.flatMap(([name, aliases]) => [name, ...aliases].map(a => [slug(a), slug(name)])));
export const canonicalName = name => names.get(name.trim().toLowerCase()) || name;
export const canonicalId = id => ids.get(id) || id;

export const aliasesFor = name => EXERCISE_GROUPS.find(([n]) => n.toLowerCase() === name.toLowerCase())?.[1] || [];

// A short cue shown with an exercise whose canonical name drops a detail the longer spelling carried.
const CUES = {
  "Cardio": "Bike, swim or incline walk.",
};
export const exerciseCue = name => CUES[canonicalName(name)] || "";
