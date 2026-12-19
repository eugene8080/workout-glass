// Assemble the silent rough cut of the Workout Glass promo (16:9, 1920x1080, 30 fps) from local media.
//   node scripts/build-promo-cut.mjs <lifestyle folder> <work folder>
// <lifestyle folder>: scene-NN.jpg/.mp4, cast-*.jpg and capture/tennis/* (gitignored, outside the repo).
// <work folder>:      capture/ (screens + g2/frames), where cards, segments and out/ are written.
// A shot whose AI still or clip is missing runs as a labelled placeholder, so the cut can be timed now and the
// real shots drop in later with no edit: the script picks scene-NN.mp4, then scene-NN.jpg, then the placeholder.
// Narration and music are added after this lock (docs/video/storyboard-workout-glass.md). Needs ffmpeg and
// Playwright (cards are rendered from HTML, so no font path or drawtext escaping is involved).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const [life, work] = process.argv.slice(2).map(p => path.resolve(p));
assert.ok(life && work, 'Usage: node scripts/build-promo-cut.mjs <lifestyle folder> <work folder>');
const cap = path.join(work, 'capture');
const tennis = path.join(life, 'capture', 'tennis');
const seg = path.join(work, 'segments');
const cards = path.join(work, 'cards');
const out = path.join(work, 'out');
await Promise.all([seg, cards, out].map(d => mkdir(d, { recursive: true })));
const icon = readFileSync(new URL('../public/icons/icon.svg', import.meta.url), 'utf8');

const W = 1920, H = 1080, FPS = 30;
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
const need = file => { assert.ok(existsSync(file), 'Missing input: ' + file); return file; };

// ---- Cards (rendered with Playwright) -------------------------------------------------------------------------
const css = `html,body{margin:0;width:${W}px;height:${H}px;background:transparent;font-family:"Segoe UI",Arial,sans-serif;color:#e4ece1}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}`;
const pages = {
  'end-card': `<body style="background:#000"><div class="c"><div style="width:260px;height:260px;border-radius:56px;overflow:hidden">${icon.replace('<svg ', '<svg width="260" height="260" ')}</div>
    <div style="font-size:92px;font-weight:700;margin-top:48px;letter-spacing:1px">Workout Glass</div>
    <div style="font-size:44px;margin-top:18px;color:#ace6c7">by Quiet Signal Apps</div>
    <div style="font-size:38px;margin-top:40px;opacity:.85">Available on Even Hub</div></div></body>`,
  'disclosure': `<body><div style="position:absolute;left:0;right:0;bottom:46px;text-align:center"><span style="font-size:30px;background:rgba(0,0,0,.62);padding:10px 26px;border-radius:8px">Scenes made with AI. The glasses display is the real app.</span></div></body>`,
  'tag-placeholder': `<body><div style="position:absolute;left:36px;top:30px;font-size:26px;font-weight:700;background:#b3261e;color:#fff;padding:8px 18px;border-radius:6px;letter-spacing:1px">PLACEHOLDER: AI shot pending</div></body>`,
  'gemini-card': `<body style="background:#101410"><div class="c"><div style="font-size:30px;letter-spacing:3px;color:#ace6c7">PLACEHOLDER</div>
    <div style="font-size:64px;font-weight:700;margin-top:20px">Real Gemini recording</div>
    <div style="font-size:34px;margin-top:22px;max-width:1300px;line-height:1.4;opacity:.85">Paste the app prompt, add the tennis request, send, then copy the workout block. Screen-record the Gemini site with the account area hidden. File: capture/tennis/03c-gemini-request-and-reply.mp4</div></div></body>`,
};
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  for (const [name, body] of Object.entries(pages)) {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${body}`);
    await page.screenshot({ path: path.join(cards, name + '.png'), omitBackground: !/background:#/.test(body.slice(0, 40)) });
  }
} finally { await browser.close(); }
const card = name => path.join(cards, name + '.png');

// ---- Building blocks ------------------------------------------------------------------------------------------
const enc = ['-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', String(FPS), '-crf', '16'];
const silent = ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];
const finish = (name, secs) => [...enc, '-t', String(secs), '-c:a', 'aac', '-shortest', path.join(seg, name + '.mp4')];
// Dark, blurred backdrop from any picture: keeps the phone readable and the frame full.
const backdrop = (label, dark = 0.35) => `[${label}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=40,eq=brightness=-${dark}:saturation=0.8`;
const PHONE_H = 960, PHONE_W = 444; // 390x844 CSS px at the phone's aspect, even width

/** A lifestyle shot: the clip if it exists, else the approved still with a slow 5% push-in, else a placeholder. */
function lifestyle(name, secs, scene, standIn) {
  const clip = path.join(life, scene + '.mp4'), still = path.join(life, scene + '.jpg');
  const zoom = `zoompan=z='1+0.05*on/(${secs}*${FPS})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${secs * FPS}:s=${W}x${H}:fps=${FPS}`;
  if (existsSync(clip)) {
    ff('-i', clip, ...silent, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, ...finish(name, secs));
    return 'clip';
  }
  if (existsSync(still)) {
    ff('-loop', '1', '-i', still, ...silent, '-vf', `scale=${W * 2}:-2,${zoom}`, ...finish(name, secs));
    return 'still';
  }
  // Placeholder: the approved cast picture as a stand-in, tagged so nobody mistakes it for the final shot.
  const base = existsSync(path.join(life, standIn)) ? path.join(life, standIn) : card('gemini-card');
  ff('-loop', '1', '-i', base, '-i', card('tag-placeholder'), ...silent,
    '-filter_complex', `[0]split[a][b];${backdrop('a')}[bg];[b]scale=-2:${H}[fg];[bg][fg]overlay=(W-w)/2:0[v];[v][1]overlay=0:0`, ...finish(name, secs));
  return 'placeholder';
}

/** Phone screen(s) centred over a dark blurred backdrop. `inputs` are stills or videos shown in turn. */
function phone(name, secs, bgImage, parts, tag = false) {
  // parts: [{file, secs, video?, from?}] -> each becomes a scaled phone strip, concatenated, then composed.
  const lists = [];
  parts.forEach((p, i) => {
    const f = path.join(seg, `${name}-p${i}.mp4`);
    const pre = p.video ? ['-ss', String(p.from ?? 0), '-i', need(p.file)] : ['-loop', '1', '-i', need(p.file)];
    // A still gets a gentle 3% push-in so the screen does not feel frozen; videos play as recorded.
    const vf = p.video
      ? `fps=${FPS},scale=${PHONE_W}:${PHONE_H}:flags=lanczos,tpad=stop_mode=clone:stop_duration=${p.secs}`
      : `scale=${PHONE_W * 2}:${PHONE_H * 2}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${PHONE_W * 2}:${PHONE_H * 2}:(ow-iw)/2:(oh-ih)/2:#161616,zoompan=z='1+0.03*on/(${p.secs}*${FPS})':x='iw/2-(iw/zoom/2)':y='0':d=${p.secs * FPS}:s=${PHONE_W}x${PHONE_H}:fps=${FPS}`;
    ff(...pre, '-vf', vf, '-an', ...enc, '-t', String(p.secs), f);
    lists.push(f);
  });
  const listFile = path.join(seg, name + '-list.txt');
  return writeFile(listFile, lists.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n')).then(() => {
    const strip = path.join(seg, name + '-strip.mp4');
    ff('-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', strip);
    const extra = tag ? ['-i', card('tag-placeholder')] : [];
    ff('-loop', '1', '-i', bgImage, '-i', strip, ...extra, ...silent,
      '-filter_complex', `${backdrop('0:v')}[bg];[1:v]pad=iw+8:ih+8:4:4:color=#2c3b2e[ph];[bg][ph]overlay=(W-w)/2:(H-h)/2:shortest=1[v]${tag ? ';[v][2:v]overlay=0:0[v2]' : ''}`,
      '-map', tag ? '[v2]' : '[v]', '-map', `${tag ? 3 : 2}:a`, ...finish(name, secs));
  });
}

/** Overlay the disclosure caption on an existing segment. */
function disclose(name) {
  const input = path.join(seg, name + '.mp4'), outFile = path.join(seg, name + '-cap.mp4');
  ff('-i', input, '-i', card('disclosure'), '-filter_complex', '[0:v][1:v]overlay=0:0', '-map', '0:a', ...enc, '-c:a', 'copy', outFile);
  return name + '-cap';
}

// ---- Segments, in script order (docs/video/storyboard-workout-glass.md) ----------------------------------------
const status = {};
const t = f => path.join(tennis, f);
const secondBg = path.join(life, 'cast-second.jpg');
const gymBg = path.join(life, 'scene-01.jpg');

status['s01 notebook (0-4 s)'] = lifestyle('s01-notebook', 4, 'scene-01', 'cast-lead.jpg');
await phone('s02-log', 4, gymBg, [{ file: path.join(cap, '01-workout-log.webm'), video: true, from: 0.6, secs: 4 }]);
status['s03 second lifter copies prompt (8-12 s)'] = existsSync(path.join(life, 'scene-03.jpg')) || existsSync(path.join(life, 'scene-03.mp4')) ? 'real' : 'placeholder';
await phone('s03-copy', 4, existsSync(path.join(life, 'scene-03.jpg')) ? path.join(life, 'scene-03.jpg') : secondBg,
  [{ file: t('03a-copy-prompt.png'), secs: 2 }, { file: t('03b-prompt-copied.png'), secs: 2 }], status['s03 second lifter copies prompt (8-12 s)'] === 'placeholder');
const gemini = t('03c-gemini-request-and-reply.mp4');
status['s04 real Gemini recording (12-20 s)'] = existsSync(gemini) ? 'real' : 'placeholder';
if (existsSync(gemini)) ff('-i', gemini, ...silent, '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,fps=${FPS}`, ...finish('s04-gemini', 8));
else ff('-loop', '1', '-i', card('gemini-card'), ...silent, '-vf', 'format=yuv420p', ...finish('s04-gemini', 8));
await phone('s05-paste', 8, secondBg, [{ file: t('03d-paste-workout.png'), secs: 4 }, { file: t('03e-workout-applied.png'), secs: 4 }]);
await phone('s06-gallery', 12, gymBg, [
  { file: t('04a-workout-gallery.png'), secs: 3 }, { file: t('04b-lift-and-youtube-link.png'), secs: 3 },
  { file: t('04c-youtube-popup.png'), secs: 3 }, { file: t('04d-set-logged.png'), secs: 3 },
]);
status['s07a phone into pocket, scene-04 (40-44 s)'] = lifestyle('s07a-pocket', 4, 'scene-04', 'cast-second.jpg');

// s07b: the real G2 framebuffer over the POV. Frames 10.. of the capture are the Tennis Leg Day set and rest.
const g2 = path.join(cap, 'g2', 'frames');
const timeline = JSON.parse(readFileSync(path.join(cap, 'g2', 'timeline.json'), 'utf8'));
const firstFrame = 10, g2Secs = 9, g2Fps = 1000 / timeline.frameIntervalMs;
assert.ok(timeline.frames >= firstFrame + g2Secs * g2Fps, 'Not enough G2 frames for 9 s');
const povClip = path.join(life, 'scene-05.mp4'), povStill = path.join(life, 'scene-05.jpg');
const havePov = existsSync(povClip) || existsSync(povStill);
status['s07b G2 HUD over POV, scene-05 (44-53 s)'] = havePov ? 'real POV' : 'placeholder POV (HUD is real)';
const povIn = existsSync(povClip) ? ['-stream_loop', '-1', '-i', povClip] : ['-loop', '1', '-i', existsSync(povStill) ? povStill : gymBg];
// HUD: flatten the RGBA frame on black, Lanczos upscale only (HUD Desk's B-Normal treatment), screen blend so black
// stays clear glass and the green light adds. The waveguide is screen-locked: centred, not tracking the picture.
ff(...povIn, '-framerate', String(g2Fps), '-start_number', String(firstFrame), '-i', path.join(g2, '%04d.png'), ...(havePov ? [] : ['-i', card('tag-placeholder')]), ...silent,
  '-filter_complex',
  `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=${havePov ? 3 : 30},eq=brightness=-0.45[bg];` +
  `color=black:s=1600x800:r=${FPS}[k];[1:v]format=rgba,scale=1600:800:flags=lanczos,fps=${FPS}[h];[k][h]overlay=format=auto:shortest=1[flat];` +
  `[flat]pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,format=gbrp[hud];[bg]format=gbrp[bgp];[bgp][hud]blend=all_mode=screen,format=yuv420p[v0]${havePov ? '' : ';[v0][2:v]overlay=0:0[v]'}`,
  '-map', havePov ? '[v0]' : '[v]', '-map', `${havePov ? 2 : 3}:a`, ...finish('s07b-g2', g2Secs));

// 53-60 s: Week calendar, then the five-series progress graph.
await phone('s08-week-progress', 7, gymBg, [
  { file: path.join(cap, '06-week.webm'), video: true, from: 1.0, secs: 3.4 },
  { file: t('06a-progress-five-series.png'), secs: 3.6 },
]);
// 60-70 s: Settings, Backup. The recording runs 4.4 s; the last frame holds while the copy confirmation reads.
await phone('s09-backup', 10, gymBg, [{ file: path.join(cap, '07-export-backup.webm'), video: true, from: 0, secs: 10 }]);
// 70-75 s: end card with the disclosure caption.
ff('-loop', '1', '-i', card('end-card'), ...silent, '-vf', 'format=yuv420p', ...finish('s10-end', 5));

// ---- Join and lock --------------------------------------------------------------------------------------------
const order = [disclose('s01-notebook'), 's02-log', 's03-copy', 's04-gemini', 's05-paste', 's06-gallery', 's07a-pocket', 's07b-g2', 's08-week-progress', 's09-backup'];
const last = disclose('s10-end');
const listFile = path.join(seg, 'cut-list.txt');
await writeFile(listFile, [...order, last].map(n => `file '${path.join(seg, n + '.mp4').replace(/\\/g, '/')}'`).join('\n'));
const roughOut = path.join(out, 'workout-glass-promo-rough-silent.mp4');
// Hard cuts for the rough cut; a 0.5 s fade in and a 0.6 s fade out. Crossfades come with the final render.
ff('-f', 'concat', '-safe', '0', '-i', listFile, '-vf', 'fade=t=in:st=0:d=0.5,fade=t=out:st=74.4:d=0.6', ...enc, '-c:a', 'aac', roughOut);
await writeFile(path.join(out, 'rough-cut-status.json'), JSON.stringify({ built: new Date().toISOString(), seconds: 75, shots: status }, null, 2) + '\n');
console.log(JSON.stringify(status, null, 2));
console.log('Rough cut: ' + roughOut);
