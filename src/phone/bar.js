// Bars for barbell exercises. With a bar chosen, each set's box holds the plates only
// (in total, or per side) and the app adds the bar to get the weight that's logged.

export const BARS = [
  { id: "standard", name: "Standard barbell", kg: 20, lb: 45 },
  { id: "womens", name: "Women's barbell", kg: 15, lb: 35 },
  { id: "ez", name: "EZ-curl bar", kg: 10, lb: 25 },
  { id: "trap", name: "Trap / hex bar", kg: 20, lb: 45 },
  { id: "smith", name: "Smith machine bar", kg: 9, lb: 20 },
];

const NO_BAR = /dumbbell|\bdb\b|kettlebell|\bkb\b|machine|cable|band|goblet|bodyweight|\bbw\b|single[- ]?leg|\bsl\b|split squat|bulgarian|spanish|wall sit|hold\b|stretch|leg press|extension|nordic|landmine/i;
const STANDARD = /barbell|\bbar\b|deadlift|\bsquat|bench|overhead press|\bohp\b|military press|good morning|rack pull|\bclean\b|snatch|hip thrust|pendlay|bent[- ]over row/i;

/** The bar an exercise most likely uses, from its name, or null. */
export function detectBar(name) {
  if (/smith/i.test(name)) return "smith";
  if (/trap[- ]?bar|hex[- ]?bar/i.test(name)) return "trap";
  if (/\bez\b|ez[- ]?(bar|curl)/i.test(name)) return "ez";
  if (NO_BAR.test(name)) return null;
  return STANDARD.test(name) ? "standard" : null;
}

export const presetWeight = (type, unit) => BARS.find((b) => b.id === type)?.[unit === "kg" ? "kg" : "lb"] ?? null;
export const hasBar = (log) => !!log?.bar && log.bar.type !== "none";
const round = (x) => Math.round(x * 100) / 100;

/** Weight logged for a set: bar + plates (doubled when entered per side). */
export function totalFor(log, plates) {
  return round((Number(log.bar.weight) || 0) + (plates || 0) * (log.bar.perSide ? 2 : 1));
}

/** Plates that make up a total weight (used when a program gives the full weight, e.g. "@ 150lb"). */
export function platesFromTotal(log, total) {
  if (total == null) return null;
  const plates = round(Math.max(0, total - (Number(log.bar.weight) || 0)) / (log.bar.perSide ? 2 : 1));
  return plates || null;
}
