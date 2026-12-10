// Boot: connect to the Even app (or run as a browser preview), load saved state, then drive the glasses
// and the phone page from one App instance. Lifecycle handling follows Workout Glass 0.2.x, which kept a
// deadline-based timer running for 15 minutes on G2 with the phone locked.
import { waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk';
import { App, type Platform } from './app.ts';
import { toAction, type RawEvent } from './input.ts';
import { nativeTransport } from './native.ts';
import { mountPhone } from './phone.ts';
import type { Frame } from './screens.ts';
import { NativeWriter } from './writer.ts';
import './style.css';

const params = new URLSearchParams(location.search);
const browserOnly = params.get('browser') === '1';
const TICK_MS = 1000;
const BRIDGE_TIMEOUT_MS = 10_000;

function log(kind: string, detail = ''): void {
  // Only app events and timings; never routine names, logged values or device identifiers.
  console.info('[workout-glass]', kind, detail);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function showFatal(message: string): void {
  const root = document.getElementById('app');
  if (!root) return;
  const box = document.createElement('section');
  box.className = 'card fatal';
  box.setAttribute('role', 'alert');
  box.textContent = message;
  root.prepend(box);
}

async function connect(): Promise<EvenAppBridge> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The Even app bridge did not answer. Open Workout Glass from the Even app.')), BRIDGE_TIMEOUT_MS);
  });
  try { return await Promise.race([waitForEvenAppBridge(), timeout]); }
  finally { clearTimeout(timer); }
}

async function boot(): Promise<void> {
  const bootAt = performance.now();
  const bridge = browserOnly ? null : await connect();
  let writer: NativeWriter | null = null;
  let lastFrame: Frame | null = null;

  // Storage calls run one at a time, in order, across both keys.
  let storageChain: Promise<void> = Promise.resolve();
  const platform: Platform = {
    async read(key) {
      if (!bridge) return localStorage.getItem(key);
      const value = await bridge.getLocalStorage(key);
      return value === '' ? null : value;
    },
    write(key, value) {
      const result = storageChain.then(async () => {
        if (!bridge) { localStorage.setItem(key, value); return; }
        if (!await bridge.setLocalStorage(key, value)) throw new Error('The Even app refused to save');
      });
      storageChain = result.catch(() => {});
      return result;
    },
    async exit() {
      log('exit-requested');
      if (bridge) await bridge.shutDownPageContainer(1);
    },
    render(frame) {
      lastFrame = frame;
      writer?.request(frame);
    },
  };

  const app = new App(platform);
  if (bridge) {
    // Successful image uploads reset the failure count, so one bad send does not disable the big digits.
    writer = new NativeWriter(nativeTransport(bridge), frame => app.displayResult(true, frame.image !== null), (error, frame) => {
      app.displayResult(false, frame.image !== null);
      log('display-error', errorText(error));
    });
  }

  try { await app.load(Date.now()); }
  catch (error) { log('load-error', errorText(error)); app.failLoad(`Reading saved data failed: ${errorText(error)}`, Date.now()); }
  const phone = mountPhone(document.getElementById('app')!, app, {
    now: () => Date.now(),
    mode: browserOnly ? 'Browser preview: data is kept in this browser only; nothing is shown on glasses.' : '',
  });
  if (params.get('test') === '1') (window as unknown as { __wg: unknown }).__wg = { app, settle: () => writer?.settle() };
  log('ready', `${Math.round(performance.now() - bootAt)} ms`);

  if (bridge) {
    bridge.onEvenHubEvent(event => {
      const action = toAction(event as unknown as RawEvent);
      if (action) app.handle(action, Date.now());
    });
    // Remount the page after the glasses reconnect. Only the paired glasses' serial is tracked, in memory.
    let glassesSerial: string | undefined;
    let disconnected = false;
    const onStatus = (serial: string | undefined, connectType: string): void => {
      if (glassesSerial && serial && serial !== glassesSerial) return;
      if (connectType === 'connected') {
        if (disconnected) { disconnected = false; writer?.invalidate(); app.render(Date.now()); log('glasses-reconnected'); }
      } else if (connectType === 'disconnected' || connectType === 'connectionFailed') disconnected = true;
    };
    void bridge.getDeviceInfo().then(device => {
      glassesSerial = device?.sn;
      if (device) onStatus(device.sn, String(device.status?.connectType ?? ''));
    }).catch(error => log('device-info-error', errorText(error)));
    bridge.onDeviceStatusChanged(status => onStatus(status.sn, String(status.connectType)));
  }

  // A resumed WebView may have lost the glasses page: remount, and apply any rest that ended meanwhile.
  // As in 0.2.x, only pageshow and resume remount; a plain visibility change just catches up the clock.
  const resume = (): void => { writer?.invalidate(); app.tick(Date.now()); phone.tick(); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { app.tick(Date.now()); phone.tick(); } else void app.flush();
  });
  window.addEventListener('pageshow', resume);
  document.addEventListener('resume', resume);
  window.addEventListener('pagehide', () => { void app.flush(); });

  // Ticks are scheduled from completion against a monotonic due time: WebView timers can fire early or
  // late, and a late one simply finds the rest deadline already passed.
  const scheduleNextTick = (): void => {
    const due = performance.now() + TICK_MS;
    const check = (): void => {
      const delay = due - performance.now();
      if (delay > 0) { setTimeout(check, Math.ceil(delay)); return; }
      try {
        app.tick(Date.now());
        phone.tick();
      } catch (error) { log('tick-error', errorText(error)); }
      scheduleNextTick();
    };
    setTimeout(check, TICK_MS);
  };
  scheduleNextTick();
  if (lastFrame) writer?.request(lastFrame);
}

void boot().catch(error => {
  log('startup-error', errorText(error));
  showFatal(`Workout Glass could not start: ${errorText(error)}. Your saved data was not changed.`);
});
