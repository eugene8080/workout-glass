// Store icon: the hexagon drawn on a 12 x 12 grid of 2 x 2 pixel blocks, written as the 24 x 24 PNG the
// Even Hub CLI accepts, an SVG source, and a 10x preview. The checks below mirror the documented CLI
// icon rules (docs: CLI > Apps > Icon rules), so a bad edit fails here before any upload.
// Usage: npm run icon
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { decodePng, encodePngRgba } from './png.mjs';

// The developer's hexagon logo with two of its three faces white (upper left and upper right) and the lower
// face left open, at the CLI's icon size: one colour on a 12 x 12 grid of 2 x 2 blocks. The open column between
// the two white faces stands in for the logo's vertical stroke.
const GRID = [
  '.....##.....',
  '...##.###...',
  '.####.#####.',
  '#####.######',
  '#####.######',
  '#####.######',
  '#####.######',
  '####....####',
  '##........##',
  '.##......##.',
  '...##..##...',
  '.....##.....',
];
const SIZE = 24;
const ON = [0xf4, 0xf4, 0xf4, 0xff];   // the only opaque colour the CLI accepts
const out = fileURLToPath(new URL('../store/icon/', import.meta.url));

function pixels(scale = 1, background = null) {
  const size = SIZE * scale;
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const lit = GRID[Math.floor(y / scale / 2)][Math.floor(x / scale / 2)] === '#';
    const colour = lit ? ON : background;
    if (colour) rgba.set(colour, (y * size + x) * 4);
  }
  return rgba;
}

/** The CLI's checks: 24 x 24; each pixel fully transparent or opaque #F4F4F4; complete 2 x 2 blocks. */
export function validateIcon(png) {
  assert.deepEqual([png.width, png.height, png.channels], [SIZE, SIZE, 4], 'icon must be 24 x 24 RGBA');
  const at = (x, y) => png.data.subarray((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4);
  const visible = (x, y) => at(x, y)[3] !== 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const [r, g, b, a] = at(x, y);
    assert.ok(a === 0 || (a === 255 && r === 0xf4 && g === 0xf4 && b === 0xf4), `pixel ${x},${y} colour`);
  }
  // Raster scan: each unconsumed visible pixel starts a block with its right, lower and lower-right neighbours.
  const used = new Set();
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (!visible(x, y) || used.has(`${x},${y}`)) continue;
    assert.ok(x < SIZE - 1 && y < SIZE - 1, `block at ${x},${y} starts on the last row or column`);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      assert.ok(visible(x + dx, y + dy), `incomplete 2x2 block at ${x},${y}`);
      used.add(`${x + dx},${y + dy}`);
    }
  }
}

await mkdir(out, { recursive: true });
const icon = encodePngRgba(SIZE, SIZE, pixels());
validateIcon(decodePng(icon));
assert.ok(icon.length <= 1_000_000);
await writeFile(`${out}icon-24.png`, icon);
// A 240 px preview on black, the way the glasses and the store tile show it.
await writeFile(`${out}icon-preview-240.png`, encodePngRgba(SIZE * 10, SIZE * 10, pixels(10, [0, 0, 0, 255])));
const rects = [];
GRID.forEach((row, gy) => [...row].forEach((cell, gx) => { if (cell === '#') rects.push(`<rect x="${gx * 2}" y="${gy * 2}" width="2" height="2"/>`); }));
await writeFile(`${out}icon.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="240" height="240" shape-rendering="crispEdges">
  <title>Workout Glass</title>
  <!-- Source for icon-24.png: the hexagon on a 12 x 12 grid of 2 x 2 blocks, colour #F4F4F4, transparent background. -->
  <g fill="#F4F4F4">
    ${rects.join('\n    ')}
  </g>
</svg>
`);
console.log(`Icon written and validated: store/icon/icon-24.png (${icon.length} bytes), icon.svg, icon-preview-240.png`);
