// Maps raw Even Hub events to app actions. Pure, so the routing rules are unit-tested.
//
// Routing (Even Hub docs, Device APIs > Event routing): with a text container capturing input, presses
// and double presses arrive on sysEvent and swipes arrive on textEvent as scroll-boundary events. A missing
// eventType inside an existing envelope means CLICK_EVENT (0), because the host omits zero values.
// Lifecycle and IMU events also arrive on sysEvent, with their own types, and must never count as taps.

/** Numeric values of the SDK's OsEventTypeList (SDK 0.0.16), mirrored so this module needs no SDK. */
export const EVENT = {
  CLICK: 0,
  SCROLL_TOP: 1,
  SCROLL_BOTTOM: 2,
  DOUBLE_CLICK: 3,
  FOREGROUND_ENTER: 4,
  FOREGROUND_EXIT: 5,
  ABNORMAL_EXIT: 6,
  SYSTEM_EXIT: 7,
  IMU_DATA: 8,
  LONG_PRESS: 9,
  LONG_PRESS_RELEASE: 10,
} as const;

export type Action = 'press' | 'double' | 'up' | 'down' | 'hold' | 'release' | 'foreground-enter' | 'foreground-exit' | 'exit';

interface Envelope { eventType?: unknown }
export interface RawEvent {
  sysEvent?: Envelope | null;
  textEvent?: Envelope | null;
  listEvent?: Envelope | null;
  [key: string]: unknown;
}

/** Hosts may send the enum as a number or as its name; normalise both. Unknown values give null. */
function typeOf(envelope: Envelope): number | null {
  const raw = envelope.eventType;
  if (raw === undefined || raw === null) return EVENT.CLICK;
  if (typeof raw === 'number') return Number.isInteger(raw) ? raw : null;
  if (typeof raw === 'string') {
    const name = raw.toUpperCase().replace(/_EVENT$/, '');
    const map: Record<string, number> = {
      CLICK: 0, SCROLL_TOP: 1, SCROLL_BOTTOM: 2, DOUBLE_CLICK: 3, FOREGROUND_ENTER: 4, FOREGROUND_EXIT: 5,
      ABNORMAL_EXIT: 6, SYSTEM_EXIT: 7, IMU_DATA_REPORT: 8, LONG_PRESS: 9, LONG_PRESS_RELEASE: 10,
    };
    return name in map ? map[name] : null;
  }
  return null;
}

export function toAction(event: RawEvent | null | undefined): Action | null {
  if (!event || typeof event !== 'object') return null;
  // Long press pairs and lifecycle events can arrive in any envelope; check them first.
  for (const envelope of [event.sysEvent, event.textEvent, event.listEvent]) {
    if (!envelope || typeof envelope !== 'object' || envelope.eventType === undefined) continue;
    const type = typeOf(envelope);
    if (type === EVENT.LONG_PRESS) return 'hold';
    if (type === EVENT.LONG_PRESS_RELEASE) return 'release';
    if (type === EVENT.SYSTEM_EXIT || type === EVENT.ABNORMAL_EXIT) return 'exit';
    if (type === EVENT.FOREGROUND_ENTER) return 'foreground-enter';
    if (type === EVENT.FOREGROUND_EXIT) return 'foreground-exit';
  }
  const envelope = event.textEvent ?? event.listEvent ?? event.sysEvent;
  if (!envelope || typeof envelope !== 'object') return null;
  // A sysEvent that carries IMU data is never a tap, even if its type is missing.
  if (envelope === event.sysEvent && 'imuData' in envelope && (envelope as Record<string, unknown>).imuData) return null;
  switch (typeOf(envelope)) {
    case EVENT.CLICK: return 'press';
    case EVENT.DOUBLE_CLICK: return 'double';
    case EVENT.SCROLL_TOP: return 'up';
    case EVENT.SCROLL_BOTTOM: return 'down';
    default: return null;
  }
}
