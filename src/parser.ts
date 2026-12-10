// "Paste a routine": reads a routine from plain text, one exercise per line. A trimmed port of the
// author's own workout-app parser (MIT here): the everyday-wording normaliser and the prescription
// reader, without weekday sections, cross-references, cue aliases or tracks.
//
//   Upper body                      <- optional first line without sets: the routine name
//   Bench press: 3x8 @ 40kg, rest 2 min
//   - Pull-ups 3 sets of 6
//   Lunges: 3x10 each side @ 10 kg
//   Plank: 2 x 45 seconds
import { LIMITS, newId, type Exercise, type Routine, type Settings, type Unit } from './model.ts';

export interface ParseResult {
  routine: Routine | null;
  /** Lines that were read with an assumption the user should check. */
  warnings: string[];
  /** Reasons nothing could be read. */
  problems: string[];
}

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
const BULLET = /^\s*(?:[-*•·]+|\d{1,2}[.)])\s*/;
const EACH_SIDE = /\b(?:each|per)\s+(?:side|leg|arm)\b|\beach\b|\/\s*side\b/i;

/**
 * Rewrites everyday wording into the short form the reader parses (from the original parser):
 * "three times 10" / "3 sets of 10" / "10 reps x 3 sets" -> "3x10"; "at 60 kilos" -> "@ 60kg"; "45 seconds" -> "45s".
 */
export function normalizeRx(line: string): string {
  let s = line.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b(?=\s*(?:times|sets?\b|x\b|×|by\b|reps?\b|rounds?\b))/gi,
    word => String(NUMBER_WORDS[word.toLowerCase()]));
  s = s.replace(/(\d+(?:\s*-\s*\d+)?)\s*reps?\s*(?:x|×|for|by)\s*(\d+)\s*(?:sets?|rounds?)\b/gi, (_, reps: string, sets: string) => `${sets}x${reps.replace(/\s+/g, '')}`);
  s = s.replace(/(\d+)\s*(?:times|sets?\s+of|sets?\s*(?:x|×)|rounds?\s+of|by)\s*(\d+(?:\s*-\s*\d+)?)(?:\s*reps?\b)?/gi, (_, sets: string, reps: string) => `${sets}x${reps.replace(/\s+/g, '')}`);
  s = s.replace(/(\d+)\s*sets?\s*,?\s*(?:of\s*)?(\d+(?:-\d+)?)\s*reps?\b/gi, '$1x$2');
  s = s.replace(/(\d+)\s*[x×]\s+(\d)/g, '$1x$2');
  s = s.replace(/(\d+)\s*(?:seconds|secs?)\b/gi, '$1s');
  s = s.replace(/(\d+)\s*(?:minutes|mins)\b/gi, '$1 min');
  s = s.replace(/(?:\s*(?:@|\bat\b|\bwith\b))?\s*(\d+(?:\.\d+)?)\s*(kgs?|kilos?|kilograms?|lbs?|pounds?)\b/gi,
    (_, n: string, u: string) => ` @ ${n}${/^k/i.test(u) ? 'kg' : 'lb'}`);
  return s.replace(/\s{2,}/g, ' ').trim();
}

/** "45s" -> 45, "2 min" -> 120, "30-45s" -> 45. null when the target is not a time. */
export function parseSeconds(target: string): number | null {
  const m = target.trim().match(/^(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*(s|sec|secs|min|mins|m)$/i);
  if (!m) return null;
  const value = parseFloat(m[2] ?? m[1]);
  return Math.round(/^m/i.test(m[3]) ? value * 60 : value);
}

interface Prescription {
  sets: number;
  mode: 'reps' | 'seconds';
  target: number;
  weight: number | null;
  unit: Unit | null;
  rest: number | null;
  eachSide: boolean;
  ranged: boolean;
}

/** Reads "3x10 @ 20kg, rest 90s each side" and similar. null when no sets or time are present. */
function parsePrescription(raw: string): Prescription | null {
  let text = raw.trim();
  let rest: number | null = null;
  const restMatch = text.match(/[,;]?\s*\brest\s*:?\s*(\d+(?:\.\d+)?\s*(?:s|sec|secs|min|mins|m))\b/i);
  if (restMatch) {
    rest = parseSeconds(restMatch[1].replace(/\s+/g, ''));
    text = text.replace(restMatch[0], '').trim();
  }
  let weight: number | null = null;
  let unit: Unit | null = null;
  const w = text.match(/@\s*(\d+(?:\.\d+)?)\s*(kg|lb)?/i);
  if (w) {
    weight = parseFloat(w[1]);
    unit = w[2] ? (w[2].toLowerCase() as Unit) : null;
    text = text.replace(w[0], '').trim();
  }
  const eachSide = EACH_SIDE.test(text);
  text = text.replace(EACH_SIDE, '').replace(/[,;]\s*$/, '').replace(/\s{2,}/g, ' ').trim();
  let sets: number;
  let target: string;
  const m = text.match(/^(\d+)\s*[x×]\s*(.+)$/i);
  if (m) { sets = parseInt(m[1], 10); target = m[2].trim(); }
  else if (parseSeconds(text) !== null) { sets = 1; target = text; }
  else return null;
  const seconds = parseSeconds(target.replace(/\s+/g, ''));
  if (seconds !== null) return { sets, mode: 'seconds', target: seconds, weight, unit, rest, eachSide, ranged: /[-–]/.test(target) };
  const reps = target.match(/^(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:reps?)?$/i);
  if (!reps) return null;
  return { sets, mode: 'reps', target: parseInt(reps[2] ?? reps[1], 10), weight, unit, rest, eachSide, ranged: !!reps[2] };
}

/** Split one line into a name and a prescription: "Name: rx", "Name - rx" or "Name rx". */
function splitLine(line: string): { name: string; rx: Prescription | null } {
  const colon = line.lastIndexOf(':');
  if (colon > 0) {
    const rx = parsePrescription(line.slice(colon + 1));
    if (rx) return { name: line.slice(0, colon), rx };
  }
  const tail = line.match(/\s((?:\d+\s*[x×]|\d+(?:-\d+)?\s*(?:s|sec|min)\b).*)$/i);
  if (tail?.index !== undefined) {
    const rx = parsePrescription(tail[1]);
    if (rx) return { name: line.slice(0, tail.index), rx };
  }
  return { name: line, rx: null };
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function parseRoutineText(text: string, settings: Settings): ParseResult {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).map((raw, i) => ({ n: i + 1, text: raw.replace(BULLET, '').trim() })).filter(l => l.text);
  if (!lines.length) return { routine: null, warnings, problems: ['Paste at least one exercise line, for example "Squat: 3x10 @ 40kg".'] };
  let name = 'Pasted routine';
  const exercises: Exercise[] = [];
  lines.forEach((line, index) => {
    const normalized = normalizeRx(line.text);
    const { name: rawName, rx } = splitLine(normalized);
    const exerciseName = rawName.replace(/\s*[-–—:,]\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameLength);
    if (!rx) {
      // A first line with no sets names the routine.
      if (index === 0) { name = exerciseName.slice(0, LIMITS.nameLength) || name; return; }
      if (!exerciseName) return;
      warnings.push(`Line ${line.n}: no sets found for "${exerciseName}"; added as 3 × 10. Check it before saving.`);
      exercises.push({ id: newId('ex'), name: exerciseName, sets: 3, mode: 'reps', target: 10, weight: null, unit: settings.unit, rest: settings.rest, eachSide: false });
      return;
    }
    if (rx.ranged) warnings.push(`Line ${line.n}: a range was read as its top value (${rx.target}).`);
    const sets = clamp(rx.sets, 1, LIMITS.sets);
    if (sets !== rx.sets) warnings.push(`Line ${line.n}: sets limited to ${sets}.`);
    let weight = rx.weight === null ? null : Math.round(rx.weight * 4) / 4;
    if (weight !== null && weight > LIMITS.weight) { weight = LIMITS.weight; warnings.push(`Line ${line.n}: weight limited to ${LIMITS.weight}.`); }
    exercises.push({
      id: newId('ex'),
      name: exerciseName || `Exercise ${exercises.length + 1}`,
      sets,
      mode: rx.mode,
      target: clamp(rx.target, 1, rx.mode === 'reps' ? LIMITS.reps : LIMITS.seconds),
      weight,
      unit: rx.unit ?? settings.unit,
      rest: rx.rest === null ? settings.rest : clamp(rx.rest, 0, LIMITS.rest),
      eachSide: rx.eachSide,
    });
  });
  if (!exercises.length) return { routine: null, warnings, problems: ['No exercise lines found. Put one exercise on each line, for example "Squat: 3x10 @ 40kg".'] };
  if (exercises.length > LIMITS.exercises) {
    warnings.push(`Only the first ${LIMITS.exercises} exercises were kept.`);
    exercises.length = LIMITS.exercises;
  }
  return { routine: { id: newId('rt'), name, exercises }, warnings, problems: [] };
}
