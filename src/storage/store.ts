// On-device document store for the phone app. It replaces the original app's server sync (ApiStore) and
// keeps its document model and its in-memory shape, so the ported views read `store.data` unchanged:
//
//   data.programText / programUpdatedAt   config/program  { text, updatedAt }   all saved workouts as one text
//   data.prefs                            config/prefs    { unit, rest, viewUnit, painLimit, updatedAt }
//   data.sessions["<date>_<dayId>"]       sessions/<id>   one workout, or "<date>_body" for a body weight
//   data.media[exerciseId]                media/<id>      { video, updatedAt }  a form-video link
//
// Physical layout in the Even app's key-value storage (see kv.ts for the write queue):
//
//   wg:meta                      { app, schema, generation, months: ["2026-12", ...], updatedAt }
//   wg:<generation>:program      config/program
//   wg:<generation>:prefs        config/prefs
//   wg:<generation>:media        { "<exerciseId>": media }
//   wg:<generation>:s:<YYYY-MM>  { "<date>_<dayId>": session }   one month of sessions per key
//
// Months keep each value small and boot quick (about 12 reads a year). The meta record is the index: a new
// month is added to it before its first session is written. A restore writes a whole new generation and
// then switches wg:meta to it in one write, so an interrupted restore leaves the old data in force.
// Every edit bumps updatedAt (milliseconds since 1970); where two copies of a document meet (a duplicate
// id across month records), the newest updatedAt wins.
import { KeyValueStore, MAX_VALUE_CHARS, ValueTooLargeError } from './kv.ts';

export const SCHEMA_VERSION = 1;
export const APP_TAG = 'workout-glass';
export const META_KEY = 'wg:meta';
/** Per-device settings (appearance, chart choices, unsaved text). Not part of a backup. */
export const DEVICE_KEY = 'wg:device';
/** The glasses' display state: the selected set, rest timers and the gym clock. */
export const GLASS_KEY = 'wg:glass';
export const DAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const MAX_IMPORT_CHARS = 5_000_000;
export const MAX_PROGRAM_CHARS = 200_000;

export type Side = 'L' | 'R' | null;
export interface WorkoutSet {
  side: Side; weight: number | null; plates?: number | null; reps: number | null; seconds: number | null; done: boolean;
}
export interface Bar { type: string; weight: number | null; perSide: boolean }
export interface ExerciseLog {
  name: string; unit?: 'kg' | 'lb' | 'cm'; bar?: Bar; sets: WorkoutSet[]; pain?: number;
}
export interface Plan { name: string; text: string; updatedAt: number; savedName?: string }
export interface Session {
  id: string; date: string; dayId: string; updatedAt?: number; exercises: Record<string, ExerciseLog>;
  plan?: Plan; bodyWeight?: number; unit?: 'kg' | 'lb';
}
export interface Media { video: string | null; updatedAt?: number }
export interface Prefs { unit: 'kg' | 'lb'; rest: number; viewUnit: 'kg' | 'lb' | null; painLimit: number; updatedAt?: number }
export interface Data {
  programText: string; programUpdatedAt: number; sessions: Record<string, Session>;
  media: Record<string, Media>; prefs: Prefs | null;
}
interface Meta { app: string; schema: number; generation: number; months: string[]; updatedAt: number }

export type Problems = string[];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const optionalNumber = (v: unknown, max: number): boolean => v === null || v === undefined || finite(v, 0, max);
const monthOf = (sessionId: string): string => sessionId.slice(0, 7);

/** A real calendar date in YYYY-MM-DD (rejects 2026-02-31). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = value.match(DATE);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function validateSet(set: unknown, where: string, problems: Problems): WorkoutSet | null {
  if (!isObject(set)) { problems.push(`${where}: a set must be an object`); return null; }
  const side = set.side ?? null;
  if (side !== null && side !== 'L' && side !== 'R') problems.push(`${where}: side must be L, R or empty`);
  for (const field of ['weight', 'plates', 'reps', 'seconds'] as const) {
    if (!optionalNumber(set[field], 100_000)) problems.push(`${where}: ${field} must be a number from 0 to 100000 or empty`);
  }
  if (typeof set.done !== 'boolean') problems.push(`${where}: done must be true or false`);
  const out: WorkoutSet = {
    side: side as Side, weight: (set.weight as number | null) ?? null, reps: (set.reps as number | null) ?? null,
    seconds: (set.seconds as number | null) ?? null, done: set.done === true,
  };
  if (set.plates !== undefined) out.plates = (set.plates as number | null) ?? null;
  return out;
}

function validateLog(log: unknown, where: string, problems: Problems): ExerciseLog | null {
  if (!isObject(log)) { problems.push(`${where}: must be an object`); return null; }
  if (typeof log.name !== 'string' || !log.name.trim() || log.name.length > 160) problems.push(`${where}: name must be 1 to 160 characters`);
  if (log.unit !== undefined && !['kg', 'lb', 'cm'].includes(log.unit as string)) problems.push(`${where}: unit must be kg, lb or cm`);
  if (!Array.isArray(log.sets) || log.sets.length > 200) { problems.push(`${where}: sets must be a list of at most 200`); return null; }
  const out: ExerciseLog = { name: String(log.name ?? ''), sets: log.sets.map((s, i) => validateSet(s, `${where} set ${i + 1}`, problems)).filter((s): s is WorkoutSet => s !== null) };
  if (log.unit !== undefined) out.unit = log.unit as ExerciseLog['unit'];
  if (log.bar !== undefined) {
    const bar = log.bar;
    if (!isObject(bar) || typeof bar.type !== 'string' || bar.type.length > 40 || !optionalNumber(bar.weight, 10_000) || typeof bar.perSide !== 'boolean') {
      problems.push(`${where}: bar must be { type, weight, perSide }`);
    } else out.bar = { type: bar.type, weight: (bar.weight as number | null) ?? null, perSide: bar.perSide };
  }
  if (log.pain !== undefined) {
    if (!Number.isInteger(log.pain) || !finite(log.pain, 0, 10)) problems.push(`${where}: pain must be a whole number from 0 to 10`);
    else out.pain = log.pain as number;
  }
  return out;
}

/** Validate one session document. Returns null and adds problems when it is not usable. */
export function validateSession(id: string, raw: unknown, problems: Problems, webAppSkips?: { measurements: number }): Session | null {
  const where = `session ${id}`;
  const before = problems.length;
  if (!isObject(raw)) { problems.push(`${where}: must be an object`); return null; }
  if (raw.id !== id) problems.push(`${where}: its id field does not match`);
  if (!isIsoDate(raw.date)) problems.push(`${where}: date must be a real YYYY-MM-DD date`);
  if (typeof raw.dayId !== 'string' || ![...DAY_IDS, 'body'].includes(raw.dayId)) problems.push(`${where}: dayId must be a weekday id or body`);
  if (`${raw.date}_${raw.dayId}` !== id) problems.push(`${where}: id must be <date>_<dayId>`);
  if (raw.updatedAt !== undefined && !finite(raw.updatedAt, 0, 8.64e15)) problems.push(`${where}: updatedAt must be a time in milliseconds`);
  if (!isObject(raw.exercises)) { problems.push(`${where}: exercises must be an object`); return null; }
  const exercises: Record<string, ExerciseLog> = {};
  const entries = Object.entries(raw.exercises);
  if (entries.length > 100) problems.push(`${where}: more than 100 exercises`);
  for (const [exId, log] of entries) {
    // The web app can embed a standalone assessment inside a regular training day.
    // A real exercise may also carry a measurement, so match the generated assessment key.
    if (webAppSkips && isObject(log) && exId.startsWith('measurement-')) {
      const measurementId = isObject(log.measurement) ? log.measurement.id : log.assessmentId;
      if (typeof measurementId === 'string' && exId === `measurement-${measurementId}`) {
        webAppSkips.measurements++;
        continue;
      }
    }
    if (!/^[a-z0-9-]{1,160}$/.test(exId)) { problems.push(`${where}: exercise id "${exId.slice(0, 40)}" is not valid`); continue; }
    const valid = validateLog(log, `${where} ${exId}`, problems);
    if (valid) exercises[exId] = valid;
  }
  const out: Session = { id, date: raw.date as string, dayId: raw.dayId as string, exercises };
  if (raw.updatedAt !== undefined) out.updatedAt = raw.updatedAt as number;
  if (raw.plan !== undefined) {
    const plan = raw.plan;
    if (!isObject(plan) || typeof plan.name !== 'string' || plan.name.length > 200 || typeof plan.text !== 'string' ||
        plan.text.length > 20_000 || !finite(plan.updatedAt, 0, 8.64e15) || (plan.savedName !== undefined && typeof plan.savedName !== 'string')) {
      problems.push(`${where}: plan must be { name, text, updatedAt }`);
    } else out.plan = { name: plan.name, text: plan.text, updatedAt: plan.updatedAt as number, ...(typeof plan.savedName === 'string' ? { savedName: plan.savedName } : {}) };
  }
  if (raw.dayId === 'body') {
    if (!finite(raw.bodyWeight, 1, 1000)) problems.push(`${where}: bodyWeight must be a number from 1 to 1000`);
    if (raw.unit !== undefined && raw.unit !== 'kg' && raw.unit !== 'lb') problems.push(`${where}: unit must be kg or lb`);
    out.bodyWeight = raw.bodyWeight as number;
    if (raw.unit !== undefined) out.unit = raw.unit as 'kg' | 'lb';
  }
  return problems.length === before ? out : null;
}

function validatePrefs(raw: unknown, problems: Problems): Prefs | null {
  if (raw === null || raw === undefined) return null;
  if (!isObject(raw)) { problems.push('prefs: must be an object'); return null; }
  const out: Prefs = { unit: raw.unit === 'lb' ? 'lb' : 'kg', rest: 90, viewUnit: null, painLimit: 3 };
  if (raw.unit !== undefined && raw.unit !== 'kg' && raw.unit !== 'lb') problems.push('prefs: unit must be kg or lb');
  if (raw.rest !== undefined) { if (Number.isInteger(raw.rest) && finite(raw.rest, 0, 3600)) out.rest = raw.rest as number; else problems.push('prefs: rest must be 0 to 3600 seconds'); }
  if (raw.viewUnit !== undefined && raw.viewUnit !== null) { if (raw.viewUnit === 'kg' || raw.viewUnit === 'lb') out.viewUnit = raw.viewUnit; else problems.push('prefs: viewUnit must be kg or lb'); }
  if (raw.painLimit !== undefined && raw.painLimit !== null) { if (Number.isInteger(raw.painLimit) && finite(raw.painLimit, 0, 10)) out.painLimit = raw.painLimit as number; else problems.push('prefs: painLimit must be 0 to 10'); }
  if (raw.updatedAt !== undefined) out.updatedAt = Number(raw.updatedAt) || 0;
  return out;
}

const VIDEO = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/[^\s"'<>]{1,400}$/;
function validateMedia(raw: unknown, problems: Problems, skipped: { photos: number }, webAppSkips?: { testVideos: number }): Record<string, Media> {
  if (raw === undefined || raw === null) return {};
  if (!isObject(raw)) { problems.push('media: must be an object'); return {}; }
  const out: Record<string, Media> = {};
  for (const [id, entry] of Object.entries(raw)) {
    // Camel-case test IDs belong to the web app's Tests view. Normal exercise IDs are lowercase.
    if (webAppSkips && /^test-[a-z][a-zA-Z0-9]*[A-Z][a-zA-Z0-9]*$/.test(id) && isObject(entry)) {
      webAppSkips.testVideos++;
      continue;
    }
    if (!/^[a-z0-9-]{1,160}$/.test(id) || !isObject(entry)) { problems.push(`media ${id.slice(0, 40)}: not valid`); continue; }
    if (entry.image || entry.asset) skipped.photos++;
    if (typeof entry.video === 'string' && VIDEO.test(entry.video)) out[id] = { video: entry.video, updatedAt: Number(entry.updatedAt) || 0 };
  }
  return out;
}

export type BackupResult =
  | { ok: true; data: Data; skipped: { sessions: number; photos: number; other: string[] } }
  | { ok: false; problems: Problems };

/**
 * Validate a backup before anything is replaced. Accepts this app's backup and the original app's
 * "Download backup" file (programText + sessions). Records of features this app does not have (its other
 * sections, tests, check-ins, phases, uploaded photos) are skipped and counted; anything malformed refuses the whole
 * backup, so the current data is never partly replaced.
 */
export function parseBackup(text: string): BackupResult {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, problems: ['The backup is empty'] };
  if (text.length > MAX_IMPORT_CHARS) return { ok: false, problems: ['The backup is larger than 5 MB'] };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, problems: ['The backup is not valid JSON'] }; }
  if (!isObject(raw)) return { ok: false, problems: ['The backup must be a JSON object'] };
  if (raw.app !== undefined && raw.app !== APP_TAG) return { ok: false, problems: ['This is not a Workout Glass backup'] };
  if (raw.schema !== undefined && (!Number.isInteger(raw.schema) || (raw.schema as number) < 1)) return { ok: false, problems: ['schema: must be a positive whole number'] };
  if (typeof raw.schema === 'number' && raw.schema > SCHEMA_VERSION) {
    return { ok: false, problems: [`schema: ${raw.schema} was written by a newer version of Workout Glass; this version reads up to ${SCHEMA_VERSION}`] };
  }
  const problems: Problems = [];
  if (typeof raw.programText !== 'string' || !raw.programText.trim()) problems.push('programText: missing (is this a workout backup?)');
  else if (raw.programText.length > MAX_PROGRAM_CHARS) problems.push(`programText: longer than ${MAX_PROGRAM_CHARS} characters`);
  if (!isObject(raw.sessions)) problems.push('sessions: missing (is this a workout backup?)');
  if (problems.length) return { ok: false, problems };
  const sessions: Record<string, Session> = {};
  const skipped = { sessions: 0, photos: 0, other: [] as string[] };
  const webAppSkips = raw.app === undefined ? { measurements: 0, testVideos: 0 } : undefined;
  const entries = Object.entries(raw.sessions as Record<string, unknown>);
  if (entries.length > 20_000) return { ok: false, problems: ['sessions: more than 20000 records'] };
  for (const [id, session] of entries) {
    const dayId = isObject(session) ? session.dayId : undefined;
    // Records of the original app's features that this app does not have, and its other sections.
    if (typeof dayId === 'string' && ![...DAY_IDS, 'body'].includes(dayId)) { skipped.sessions++; continue; }
    const valid = validateSession(id, session, problems, webAppSkips);
    if (valid) sessions[id] = valid;
    if (problems.length > 50) break;
  }
  const prefs = validatePrefs(raw.prefs, problems);
  const media = validateMedia(raw.media, problems, skipped, webAppSkips);
  if (webAppSkips?.measurements) skipped.other.push(`${webAppSkips.measurements} workout measurement${webAppSkips.measurements === 1 ? '' : 's'}`);
  if (webAppSkips?.testVideos) skipped.other.push(`${webAppSkips.testVideos} test video link${webAppSkips.testVideos === 1 ? '' : 's'}`);
  if (raw.phases) skipped.other.push('training phases');
  if (problems.length) return { ok: false, problems: problems.slice(0, 20) };
  return {
    ok: true,
    data: { programText: raw.programText as string, programUpdatedAt: Number(raw.programUpdatedAt) || 0, sessions, media, prefs },
    skipped,
  };
}

/** The backup file: tagged so a restore can tell it apart from other JSON, and shaped like the original. */
export function backupDocument(data: Data, now: number, appVersion: string): string {
  return JSON.stringify({
    app: APP_TAG, appVersion, schema: SCHEMA_VERSION, exportedAt: new Date(now).toISOString(),
    programText: data.programText, programUpdatedAt: data.programUpdatedAt, sessions: data.sessions, media: data.media, prefs: data.prefs,
  }, null, 2);
}

/** Upgrades keyed by the schema they start from. Schema 1 is the first, so the table is empty. */
export type Migration = (data: Data) => Data;
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export class LoadError extends Error {
  problems: Problems;
  constructor(problems: Problems) {
    super(`Saved data could not be read: ${problems.join('; ')}`);
    this.name = 'LoadError';
    this.problems = problems;
  }
}

/** The keys a boot must read before the store can load: meta first, then the generation it names. */
export function keysFor(meta: Meta | null): string[] {
  if (!meta) return [];
  const g = meta.generation;
  return [`wg:${g}:program`, `wg:${g}:prefs`, `wg:${g}:media`, ...meta.months.map(m => `wg:${g}:s:${m}`)];
}

/**
 * The phone app's store. Same methods and `data` shape as the original LocalStore, saved through kv.ts.
 * Methods that save throw synchronously (before any change) when a value would exceed the size limit;
 * write failures after that are reported by the KeyValueStore and retried.
 */
export class DeviceStore {
  readonly kv: KeyValueStore;
  data: Data;
  private meta: Meta;
  private readonly defaultProgram: string;
  /** Set when the meta record was missing: a first run on this phone. */
  firstRun = false;
  /** True after a migration ran at load. */
  migrated = false;

  constructor(kv: KeyValueStore, defaultProgram: string) {
    this.kv = kv;
    this.defaultProgram = defaultProgram;
    this.data = { programText: defaultProgram, programUpdatedAt: 0, sessions: {}, media: {}, prefs: null };
    this.meta = { app: APP_TAG, schema: SCHEMA_VERSION, generation: 1, months: [], updatedAt: 0 };
  }

  get mode(): string { return 'device'; }

  /** Load everything. Throws LoadError (and writes nothing) when a saved record is corrupt. */
  async init(): Promise<void> {
    await this.kv.load([META_KEY, DEVICE_KEY, GLASS_KEY]);
    let meta: Meta | null;
    try { meta = this.kv.getJSON<Meta>(META_KEY); } catch { throw new LoadError(['the index record is not valid JSON']); }
    if (!meta) {
      this.firstRun = true;
      this.data.programUpdatedAt = Date.now();
      this.writeProgram();
      this.writeMeta();
      return;
    }
    const problems: Problems = [];
    if (!isObject(meta) || meta.app !== APP_TAG || !Number.isSafeInteger(meta.generation) || meta.generation < 1 ||
        !Array.isArray(meta.months) || !meta.months.every(m => typeof m === 'string' && /^\d{4}-\d{2}$/.test(m))) {
      throw new LoadError(['the index record has an unknown format']);
    }
    if (!Number.isInteger(meta.schema) || meta.schema < 1) throw new LoadError(['the index record has no schema version']);
    if (meta.schema > SCHEMA_VERSION) throw new LoadError([`the data was saved by a newer version of Workout Glass (schema ${meta.schema})`]);
    this.meta = meta;
    await this.kv.load(keysFor(meta));
    const g = meta.generation;
    const read = <T>(key: string): T | null => {
      try { return this.kv.getJSON<T>(key); } catch { problems.push(`${key} is not valid JSON`); return null; }
    };
    const program = read<{ text: unknown; updatedAt: unknown }>(`wg:${g}:program`);
    if (program && (typeof program.text !== 'string' || program.text.length > MAX_PROGRAM_CHARS)) problems.push('the saved workouts are not text');
    const data: Data = {
      programText: typeof program?.text === 'string' ? program.text : this.defaultProgram,
      programUpdatedAt: Number(program?.updatedAt) || 0,
      sessions: {}, media: {}, prefs: validatePrefs(read(`wg:${g}:prefs`), problems),
    };
    data.media = validateMedia(read(`wg:${g}:media`), problems, { photos: 0 });
    for (const month of meta.months) {
      const bucket = read<Record<string, unknown>>(`wg:${g}:s:${month}`);
      if (bucket === null) continue; // listed before its first write completed: nothing was saved there
      if (!isObject(bucket)) { problems.push(`month ${month} is not an object`); continue; }
      for (const [id, raw] of Object.entries(bucket)) {
        const session = validateSession(id, raw, problems);
        if (!session) continue;
        const existing = data.sessions[id];
        if (!existing || (session.updatedAt ?? 0) > (existing.updatedAt ?? 0)) data.sessions[id] = session;
      }
    }
    if (problems.length) throw new LoadError(problems.slice(0, 10));
    let current = data;
    for (let version = meta.schema; version < SCHEMA_VERSION; version++) {
      const step = MIGRATIONS[version];
      if (!step) throw new LoadError([`no upgrade from schema ${version}`]);
      current = step(current);
      this.migrated = true;
    }
    this.data = current;
    // A migrated dataset is written as a new generation, so the old one stays intact until the switch.
    if (this.migrated) this.rewriteAll(this.meta.generation + 1);
  }

  private key(name: string, generation = this.meta.generation): string {
    return `wg:${generation}:${name}`;
  }

  private writeMeta(): void {
    this.meta = { ...this.meta, schema: SCHEMA_VERSION, updatedAt: Date.now() };
    this.kv.setJSON(META_KEY, this.meta);
  }

  private writeProgram(generation = this.meta.generation): void {
    this.kv.setJSON(this.key('program', generation), { text: this.data.programText, updatedAt: this.data.programUpdatedAt });
  }

  /** Serialise one month. Throws ValueTooLargeError when it is over the limit, before writing. */
  private monthValue(month: string, sessions = this.data.sessions): string {
    const bucket: Record<string, Session> = {};
    for (const [id, s] of Object.entries(sessions)) if (monthOf(id) === month) bucket[id] = s;
    return JSON.stringify(bucket);
  }

  private writeMonth(month: string, generation = this.meta.generation): void {
    if (!this.meta.months.includes(month)) {
      // Index first: a crash between the two writes leaves a listed, empty month, never a lost record.
      this.meta = { ...this.meta, months: [...this.meta.months, month].sort() };
      this.writeMeta();
    }
    this.kv.set(this.key(`s:${month}`, generation), this.monthValue(month));
  }

  async setProgramText(text: string): Promise<void> {
    if (typeof text !== 'string' || text.length > MAX_PROGRAM_CHARS) throw new Error('The workouts text is too long');
    const previous = [this.data.programText, this.data.programUpdatedAt] as const;
    this.data.programText = text;
    this.data.programUpdatedAt = Date.now();
    try { this.writeProgram(); } catch (error) { [this.data.programText, this.data.programUpdatedAt] = previous; throw error; }
  }

  /** Same contract as the original LocalStore.updateSession: undo the in-memory change if saving throws. */
  private updateSession(id: string, session: Session | null): void {
    const sessions = this.data.sessions;
    const previous = sessions[id];
    if (session) sessions[id] = session; else delete sessions[id];
    try { this.writeMonth(monthOf(id)); } catch (error) {
      if (previous) sessions[id] = previous; else delete sessions[id];
      throw error;
    }
  }

  async saveSession(session: Session): Promise<void> {
    if (!session?.id || !isIsoDate(session.date)) throw new Error('A session needs an id and a date');
    this.updateSession(session.id, session);
  }

  async deleteSession(id: string): Promise<void> {
    this.updateSession(id, null);
  }

  async setMedia(exId: string, media: { video?: string | null } | null): Promise<void> {
    const video = media?.video && VIDEO.test(media.video) ? media.video : null;
    if (media?.video && !video) throw new Error('Use a full https://www.youtube.com/… or https://youtu.be/… link');
    if (video) this.data.media[exId] = { video, updatedAt: Date.now() }; else delete this.data.media[exId];
    this.kv.setJSON(this.key('media'), this.data.media);
  }

  /** Only known fields are kept, so a stray key on the in-memory prefs object is never saved. */
  async setPrefs(p: Partial<Prefs>): Promise<void> {
    const entry: Prefs = {
      unit: p.unit === 'lb' ? 'lb' : 'kg', rest: Number.isInteger(p.rest) ? p.rest as number : 90,
      viewUnit: p.viewUnit === 'kg' || p.viewUnit === 'lb' ? p.viewUnit : null,
      painLimit: Number.isInteger(p.painLimit) ? p.painLimit as number : 3, updatedAt: Date.now(),
    };
    this.data.prefs = entry;
    this.kv.setJSON(this.key('prefs'), entry);
  }

  /**
   * Replace everything with validated backup data (from parseBackup). Writes a new generation, then
   * switches the index to it in one write, then clears the old generation. Throws before changing
   * anything if a month would be too large.
   */
  async replaceAll(data: Data): Promise<void> {
    const months = [...new Set(Object.keys(data.sessions).map(monthOf))].sort();
    for (const month of months) {
      const size = this.monthValue(month, data.sessions).length;
      if (size > MAX_VALUE_CHARS) throw new ValueTooLargeError(`month ${month}`, size);
    }
    const now = Date.now();
    const sessions: Record<string, Session> = {};
    for (const [id, s] of Object.entries(data.sessions)) sessions[id] = { ...s, updatedAt: now };
    this.data = { ...data, sessions, programUpdatedAt: now };
    this.rewriteAll(this.meta.generation + 1);
  }

  private rewriteAll(generation: number): void {
    const old = this.meta;
    const months = [...new Set(Object.keys(this.data.sessions).map(monthOf))].sort();
    this.writeProgram(generation);
    if (this.data.prefs) this.kv.setJSON(this.key('prefs', generation), this.data.prefs);
    this.kv.setJSON(this.key('media', generation), this.data.media);
    for (const month of months) this.kv.set(this.key(`s:${month}`, generation), this.monthValue(month));
    // The commit: one write switches every reader to the new generation.
    this.meta = { ...old, generation, months };
    this.writeMeta();
    for (const key of keysFor(old)) this.kv.remove(key);
  }

  /**
   * 'Delete all data': remove every key Workout Glass keeps on this phone (each record of the current
   * generation, the per-device settings and the glasses state), the index last, then seal the store and wait
   * until every removal is written. Older generations were already removed by rewriteAll(). The index goes
   * last so that an interrupted erase leaves an index whose records are missing, which init() reads as empty
   * months and the starter program; deleting again finishes the job. The caller restarts the app afterwards,
   * and the restart is a first run. Throws when a removal is still refused after the retries.
   */
  async eraseAll(retries = 4, retryMs = 500): Promise<void> {
    for (const key of [...keysFor(this.meta), DEVICE_KEY, GLASS_KEY]) this.kv.remove(key);
    this.kv.remove(META_KEY);
    this.kv.seal();
    this.data = { programText: this.defaultProgram, programUpdatedAt: 0, sessions: {}, media: {}, prefs: null };
    for (let attempt = 0; ; attempt++) {
      try { await this.kv.flush(); return; } catch (error) {
        if (attempt >= retries) throw error;
        // flush() retries the refused write itself; wait a little between attempts.
        await new Promise(resolve => setTimeout(resolve, retryMs));
      }
    }
  }

  /** No uploaded photos in this version: there is no backend to serve them from. */
  assetUrl(): null { return null; }

  pending(): boolean { return this.kv.busy; }
  flush(): Promise<void> { return this.kv.flush(); }
}

/** Per-device settings in one record: appearance, chart choices and unsaved text. */
export class DeviceSettings {
  private readonly kv: KeyValueStore;
  private values: Record<string, unknown>;
  constructor(kv: KeyValueStore) {
    this.kv = kv;
    let parsed: unknown = null;
    try { parsed = kv.getJSON(DEVICE_KEY); } catch { parsed = null; }
    this.values = isObject(parsed) ? parsed : {};
  }
  get<T>(name: string): T | null { return (this.values[name] as T | undefined) ?? null; }
  set(name: string, value: unknown): void {
    if (value === null || value === undefined) delete this.values[name]; else this.values[name] = value;
    try { this.kv.setJSON(DEVICE_KEY, this.values); } catch { /* over the size limit: keep it for this visit only */ }
  }
}
