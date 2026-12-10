// Per-device settings: appearance, the All lifts chart choices and unsaved text in a day's workout box.
// The original app kept these in the browser's localStorage. In the Even app the WebView's origin can
// change between launches, so they live in the Even app's storage instead (DeviceSettings in
// src/storage/store.ts, one record under "wg:device"). main.ts installs the backing object before the
// app starts; until then reads return null and writes are kept in memory.

const memory = new Map();
let backing = null;

/** @param {{ get(name: string): unknown, set(name: string, value: unknown): void }} settings */
export function installDevice(settings) {
  backing = settings;
  for (const [name, value] of memory) backing.set(name, value);
  memory.clear();
}

export function deviceGet(name) {
  if (backing) return backing.get(name);
  return memory.has(name) ? memory.get(name) : null;
}

export function deviceSet(name, value) {
  if (backing) backing.set(name, value);
  else memory.set(name, value);
}
