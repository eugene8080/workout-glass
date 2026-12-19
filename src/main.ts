// Boot: connect to the Even app (or run as a browser preview), load the data saved on the phone, start the
// phone page, then draw the glasses from the same page. Lifecycle handling follows Workout Glass 0.2.1, which
// kept a deadline-based timer right for 15 minutes on G2 with the phone locked.
import '@fontsource/work-sans/latin-400.css';
import '@fontsource/work-sans/latin-600.css';
import '@fontsource/work-sans/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/outfit/latin-600.css';
import '@fontsource/outfit/latin-700.css';
import '@fontsource/nunito-sans/latin-400.css';
import '@fontsource/nunito-sans/latin-700.css';
import './phone/styles.css';
import { waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk';
import { KeyValueStore, browserBackend, bridgeBackend } from './storage/kv.ts';
import { DeviceSettings, DeviceStore, GLASS_KEY, LoadError } from './storage/store.ts';
import { installDevice } from './phone/device.js';
import { startApp } from './phone/app.js';
import { FormVideo, hasFormVideo } from './form-video.ts';
import { DEFAULT_PROGRAM_TEXT } from './phone/default-program.js';
import { GlassLoop, exitWithDialog } from './glass/loop.ts';
import { NativeWriter } from './glass/writer.ts';
import { nativeTransport } from './glass/native.ts';
import { toAction, type RawEvent } from './glass/input.ts';
import { VERSION } from './version.ts';

const params = new URLSearchParams(location.search);
const browserOnly = params.get('browser') === '1';
const BRIDGE_TIMEOUT_MS = 10_000;

function log(kind: string, detail = ''): void {
  // App events and timings only; never workout names, logged values or device identifiers.
  console.info('[workout-glass]', kind, detail);
}
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** A message in place of the app when it cannot start. Nothing saved is changed. */
function showFatal(title: string, lines: string[]): void {
  const root = document.getElementById('app');
  if (!root) return;
  const box = document.createElement('div');
  box.className = 'rest-card';
  box.setAttribute('role', 'alert');
  const heading = document.createElement('p');
  heading.className = 'rest-big';
  heading.textContent = title;
  box.append(heading);
  for (const line of lines) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = line;
    box.append(p);
  }
  root.replaceChildren(box);
}

function showSaveProblem(message: string | null): void {
  const el = document.getElementById('toast');
  if (!el || !message) return;
  el.textContent = message;
  el.hidden = false;
}

async function connect(): Promise<EvenAppBridge> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The Even app bridge did not answer. Open Workout Glass from the Even Realities app.')), BRIDGE_TIMEOUT_MS);
  });
  try { return await Promise.race([waitForEvenAppBridge(), timeout]); }
  finally { clearTimeout(timer); }
}

async function boot(): Promise<void> {
  const bootAt = performance.now();
  const bridge = browserOnly ? null : await connect();
  // Native storage is authoritative in the Even app: the WebView origin can change between launches, so the
  // browser's own localStorage is used only in the explicit browser preview (?browser=1).
  const kv = new KeyValueStore(bridge ? bridgeBackend(bridge) : browserBackend(localStorage));
  kv.onError = error => {
    if (error) { log('save-error', error.message); showSaveProblem("Couldn't save to the phone. Retrying…"); }
    else log('save-recovered');
  };
  const store = new DeviceStore(kv, DEFAULT_PROGRAM_TEXT);
  try {
    await store.init();
  } catch (error) {
    if (error instanceof LoadError) {
      showFatal('Saved data could not be read', [...error.problems, 'Nothing was changed or overwritten. Update Workout Glass, or contact the developer with this message.']);
      log('load-error', error.problems.join('; '));
      return;
    }
    throw error;
  }
  installDevice(new DeviceSettings(kv));
  let formVideo: FormVideo | null = null;
  const glasses = await startApp({
    store, version: VERSION,
    hasFormVideo, playFormVideo: (exercise: string) => formVideo?.open(exercise),
    glassStorage: {
      load: () => { try { return kv.getJSON(GLASS_KEY); } catch { return null; } },
      save: (snapshot: object) => { kv.setJSON(GLASS_KEY, snapshot); },
    },
  });

  const writer = bridge ? new NativeWriter(nativeTransport(bridge), () => {}, error => log('display-error', errorText(error))) : null;
  const loop = new GlassLoop({
    source: glasses, writer,
    suspendDraw: () => Boolean(formVideo?.ownsDisplay),
    exit: bridge ? exitWithDialog(bridge) : async () => { log('exit-requested', 'browser preview: nothing to close'); },
    flush: () => kv.flush(),
    // The 1-second tick also retries a refused save.
    onTick: () => { kv.retry(); },
    log,
  });
  formVideo = new FormVideo(() => bridge, () => loop.drawing, () => loop.resume());

  if (bridge) {
    bridge.onEvenHubEvent(event => {
      const raw = event as unknown as RawEvent;
      if (!formVideo.ownsDisplay) { loop.handle(raw); return; }
      const action = toAction(raw);
      if (action === 'double' || action === 'foreground-exit' || action === 'exit') formVideo.close();
      if (action === 'release' || action === 'foreground-exit' || action === 'exit') loop.handle(raw);
    });
    // Remount the page after the glasses reconnect. Only the paired glasses' serial is tracked, in memory.
    let glassesSerial: string | undefined;
    let disconnected = false;
    const onStatus = (serial: string | undefined, connectType: string): void => {
      if (glassesSerial && serial && serial !== glassesSerial) return;
      if (connectType === 'connected') {
        if (disconnected) { disconnected = false; formVideo.close(); loop.resume(); log('glasses-reconnected'); }
      } else if (connectType === 'disconnected' || connectType === 'connectionFailed') disconnected = true;
    };
    void bridge.getDeviceInfo().then(device => {
      glassesSerial = device?.sn;
      if (device) onStatus(device.sn, String(device.status?.connectType ?? ''));
    }).catch(error => log('device-info-error', errorText(error)));
    bridge.onDeviceStatusChanged(status => onStatus(status.sn, String(status.connectType)));
  }

  // A resumed WebView may have lost the glasses page: remount (as in 0.2.1, on pageshow and resume).
  // Going to the background saves everything queued.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { formVideo.close(); void kv.flush().catch(() => {}); }
    else loop.drawSoon();
  });
  window.addEventListener('pageshow', () => loop.resume());
  document.addEventListener('resume', () => loop.resume());
  window.addEventListener('pagehide', () => { void kv.flush().catch(() => {}); });
  loop.start();

  if (params.get('test') === '1') {
    (window as unknown as { __wg: unknown }).__wg = {
      glasses, loop, store,
      flush: () => kv.flush(),
      state: () => ({ ...glasses.debug(), ticks: loop.ticks, holds: loop.holds, flashing: loop.flashing, action: glasses.action(),
        pending: kv.busy, panels: glasses.panels(Date.now(), loop.flashing) }),
    };
  }
  log('ready', `${Math.round(performance.now() - bootAt)} ms${browserOnly ? ' (browser preview)' : ''}`);
}

void boot().catch(error => {
  log('startup-error', errorText(error));
  showFatal('Workout Glass could not start', [errorText(error), 'Your saved data was not changed.']);
});
