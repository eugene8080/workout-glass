// Storage format, migrations, backup export and import validation. Pure: the caller does the I/O
// (Even SDK local storage on the phone, browser localStorage in the browser preview).
import { SCHEMA_VERSION, emptyData, isObject, validateData, type Data, type Problems } from './model.ts';
import { validateActive, type Active } from './workout.ts';

/** Two keys: the small active workout is rewritten on every press; the rest only on edits. */
export const DATA_KEY = 'workoutglass.data';
export const ACTIVE_KEY = 'workoutglass.active';
export const APP_TAG = 'workout-glass';
/** Refuse oversized imports before parsing: a year of daily sessions is well under 1 MB. */
export const MAX_IMPORT_CHARS = 5_000_000;

export type Doc = Record<string, unknown>;
/** A migration upgrades a document from schema N to schema N + 1. */
export type Migration = (doc: Doc) => Doc;

/**
 * Upgrades keyed by the schema they start from. Schema 1 is the first public format, so the table is
 * empty; a future schema 2 adds `1: doc => ({ ...doc, schema: 2, newField: default })`.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export function migrate(raw: unknown, migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  current: number = SCHEMA_VERSION): { doc: Doc | null; migrated: boolean; problems: Problems } {
  if (!isObject(raw)) return { doc: null, migrated: false, problems: ['data: must be a JSON object'] };
  let doc: Doc = raw;
  const start = doc.schema;
  if (typeof start !== 'number' || !Number.isSafeInteger(start) || start < 1) {
    return { doc: null, migrated: false, problems: ['schema: missing or not a positive whole number'] };
  }
  if (start > current) {
    return { doc: null, migrated: false, problems: [`schema: ${start} was written by a newer version of Workout Glass; this version reads up to ${current}`] };
  }
  for (let version = start; version < current; version++) {
    const step = migrations[version];
    if (!step) return { doc: null, migrated: false, problems: [`schema: no upgrade from ${version} to ${version + 1}`] };
    doc = step(doc);
    if (doc.schema !== version + 1) return { doc: null, migrated: false, problems: [`schema: upgrade from ${version} did not produce ${version + 1}`] };
  }
  return { doc, migrated: start !== current, problems: [] };
}

export type Decoded =
  | { kind: 'empty' }
  | { kind: 'ok'; data: Data; migrated: boolean }
  | { kind: 'error'; problems: Problems };

/** Decode stored data. Never invents data over a corrupt record: the caller must keep the raw text. */
export function decodeData(raw: string | null | undefined): Decoded {
  if (raw === null || raw === undefined || raw === '') return { kind: 'empty' };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { kind: 'error', problems: ['Saved data is not valid JSON'] }; }
  const upgraded = migrate(parsed);
  if (!upgraded.doc) return { kind: 'error', problems: upgraded.problems };
  const { data, problems } = validateData(upgraded.doc);
  return problems.length ? { kind: 'error', problems } : { kind: 'ok', data, migrated: upgraded.migrated };
}

export function encodeData(data: Data): string {
  return JSON.stringify(data);
}

export function decodeActive(raw: string | null | undefined): { active: Active | null; problems: Problems } {
  if (raw === null || raw === undefined || raw === '' || raw === 'null') return { active: null, problems: [] };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { active: null, problems: ['Saved workout is not valid JSON'] }; }
  return validateActive(parsed);
}

export function encodeActive(active: Active | null): string {
  return active ? JSON.stringify(active) : '';
}

/** Backup file: a tagged wrapper so an import can tell a Workout Glass backup from other JSON. */
export function exportDocument(data: Data, now: number, version: string): string {
  return JSON.stringify({ app: APP_TAG, appVersion: version, schema: data.schema, exportedAt: new Date(now).toISOString(), data }, null, 2);
}

export type ImportResult = { ok: true; data: Data; migrated: boolean } | { ok: false; problems: Problems };

/**
 * Validate a pasted or chosen backup. Accepts the export wrapper or a bare data document. On any
 * problem it returns them all and the caller keeps the current data untouched.
 */
export function parseImport(textValue: string): ImportResult {
  if (typeof textValue !== 'string' || !textValue.trim()) return { ok: false, problems: ['The backup is empty'] };
  if (textValue.length > MAX_IMPORT_CHARS) return { ok: false, problems: ['The backup is larger than 5 MB'] };
  let parsed: unknown;
  try { parsed = JSON.parse(textValue); } catch { return { ok: false, problems: ['The backup is not valid JSON'] }; }
  if (!isObject(parsed)) return { ok: false, problems: ['The backup must be a JSON object'] };
  let body: unknown = parsed;
  if ('app' in parsed) {
    if (parsed.app !== APP_TAG) return { ok: false, problems: ['This is not a Workout Glass backup'] };
    body = parsed.data;
    if (isObject(body) && parsed.schema !== body.schema) return { ok: false, problems: ['The backup header and data disagree on the schema version'] };
  }
  const upgraded = migrate(body);
  if (!upgraded.doc) return { ok: false, problems: upgraded.problems };
  const { data, problems } = validateData(upgraded.doc);
  if (problems.length) return { ok: false, problems };
  return { ok: true, data, migrated: upgraded.migrated };
}

export { emptyData };
