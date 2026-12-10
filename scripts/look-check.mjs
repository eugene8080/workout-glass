// Look check: the original app and the port, the same pages and the same synthetic data, 390 px, light.
// The original is served from a local copy of its public/ folder (set ORIGINAL_PUBLIC to its path); with no
// API it runs in its local mode. Every non-local request is blocked in both (the original's Google Fonts
// therefore fall back to system fonts; the port bundles the same fonts).
// Output (gitignored): evidence-local/look/<page>-original.png, <page>-port.png and <page>-side-by-side.png.
// Usage: npm run build && ORIGINAL_PUBLIC=<path to the original public/> npm run look
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockExternal, proxySettings, verifyExit } from './browser-route.mjs';
import { demoData, originalStorage, portStorage } from './demo-data.mjs';

const originalRoot = process.env.ORIGINAL_PUBLIC?.trim();
if (!originalRoot || !existsSync(join(originalRoot, 'index.html'))) throw new Error('Set ORIGINAL_PUBLIC to the original app\'s public/ folder');
const out = fileURLToPath(new URL('../evidence-local/look/', import.meta.url));
await mkdir(out, { recursive: true });
const ORIGINAL = 'http://127.0.0.1:5193', PORT = 'http://127.0.0.1:5194';

// A plain static server for the original (it has no build step).
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const base = resolve(originalRoot);
const staticServer = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, ORIGINAL).pathname);
    const file = normalize(join(base, path === '/' ? 'index.html' : path));
    if (!file.startsWith(base + sep) && file !== base) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => staticServer.listen(5193, '127.0.0.1', r));
const portServer = await preview({ root: fileURLToPath(new URL('..', import.meta.url)), preview: { host: '127.0.0.1', port: 5194, strictPort: true }, logLevel: 'warn' });

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = new Date();
const weekday = (target) => { const d = new Date(today); d.setDate(d.getDate() - ((d.getDay() - target + 7) % 7)); return iso(d); };
const MON = weekday(1), THU = weekday(4);
const PAGES = [
  ['week', '#/'], ['day', `#/day/thu?date=${THU}`], ['exercise-barbell', `#/day/mon/0?date=${MON}`],
  ['exercise-single-leg', `#/day/thu/2?date=${THU}`], ['exercise-hold', `#/day/thu/5?date=${THU}`],
  ['workouts', '#/program'], ['progress', '#/progress'], ['settings', '#/settings'],
];
const data = demoData(today);
const proxy = proxySettings();
const browser = await chromium.launch({ channel: 'msedge', headless: true, ...(proxy ? { proxy: { server: proxy.server, bypass: proxy.bypass } } : {}) });
const files = [];
try {
  console.log(await verifyExit(browser, proxy));
  for (const [label, origin, path, seed] of [['original', ORIGINAL, '/', originalStorage(data)], ['port', PORT, '/?browser=1', portStorage(data)]]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' });
    await blockExternal(context, []);
    await context.addInitScript(entries => { for (const [k, v] of Object.entries(entries)) if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, seed);
    const page = await context.newPage();
    await page.goto(`${origin}${path}#/`);
    await page.waitForSelector('.tabbar a[aria-current="page"]');
    for (const [name, hash] of PAGES) {
      await page.evaluate(h => { location.hash = h; }, hash);
      await page.waitForTimeout(400);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${out}${name}-${label}.png`, fullPage: true });
    }
    await context.close();
  }
  // Side by side: original left, port right.
  const page = await browser.newPage({ viewport: { width: 860, height: 800 } });
  for (const [name] of PAGES) {
    const img = async label => `data:image/png;base64,${(await readFile(`${out}${name}-${label}.png`)).toString('base64')}`;
    await page.setContent(`<body style="margin:0;font:14px sans-serif;background:#ddd"><div style="display:flex;gap:20px;padding:10px;align-items:flex-start">
      <figure style="margin:0;width:390px"><figcaption>Original</figcaption><img src="${await img('original')}" style="width:390px"></figure>
      <figure style="margin:0;width:390px"><figcaption>Port</figcaption><img src="${await img('port')}" style="width:390px"></figure></div></body>`);
    await page.screenshot({ path: `${out}${name}-side-by-side.png`, fullPage: true });
    files.push(`${out}${name}-side-by-side.png`);
  }
  console.log(files.join('\n'));
} finally {
  await browser.close();
  staticServer.close();
  await new Promise(r => portServer.httpServer.close(r));
}
