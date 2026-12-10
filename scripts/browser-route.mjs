// Browser network policy for the check scripts.
//
// The app makes no network requests, so the checks only ever load 127.0.0.1. Two modes:
// - WG_BROWSER_PROXY set (for agents and CI runners that must route through an approved proxy):
//   the browser is launched with that proxy and a bypass for 127.0.0.1/localhost only, and the exit IP
//   seen inside the browser must equal WG_EXPECTED_EXIT_IP before anything else runs. A mismatch or a
//   proxy failure stops the run; there is never a direct-connection fallback.
// - Not set: every non-local request is aborted inside the browser, so nothing can leave the machine.
// Keep proxy addresses and IPs in the environment, never in tracked files.

export const LOCAL_PREFIXES = ['http://127.0.0.1:', 'http://localhost:', 'http://ipc.localhost', 'ipc:', 'data:', 'blob:', 'about:'];
export const isLocal = url => LOCAL_PREFIXES.some(prefix => url.startsWith(prefix));

export function proxySettings() {
  const server = process.env.WG_BROWSER_PROXY?.trim();
  if (!server) return null;
  // Playwright appends Chromium's "<-loopback>" rule, which sends 127.0.0.1 through the proxy despite
  // the bypass list. Keep loopback local; only external hosts use the proxy.
  process.env.PLAYWRIGHT_DISABLE_FORCED_CHROMIUM_PROXIED_LOOPBACK = '1';
  const expected = process.env.WG_EXPECTED_EXIT_IP?.trim();
  if (!expected) throw new Error('WG_BROWSER_PROXY is set but WG_EXPECTED_EXIT_IP is not; refusing to run without the exit check');
  return { server, bypass: '127.0.0.1,localhost', expected };
}

/** Check the exit IP once, inside the launched browser. Throws on mismatch; never retries directly. */
export async function verifyExit(browser, proxy) {
  if (!proxy) return 'no proxy configured: external requests are blocked';
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const response = await page.goto('https://api.ipify.org/', { timeout: 20_000 });
    const seen = (await response?.text())?.trim();
    if (!response?.ok() || seen !== proxy.expected) throw new Error('Browser exit IP does not match the expected value; stopping');
    return 'exit IP matched';
  } finally {
    await context.close();
  }
}

/** Block anything that is not local, as a second line of defence in either mode. */
export async function blockExternal(context, blocked) {
  await context.route(url => !isLocal(url.toString()), route => {
    blocked.push(route.request().url());
    return route.abort('blockedbyclient');
  });
}
