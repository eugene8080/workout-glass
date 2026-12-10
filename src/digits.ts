// Large countdown digits drawn as a greyscale bitmap. The firmware has one fixed font size, so a big
// rest timer has to be an image. Pixels are pure on (255) or off (0): no anti-aliasing, so they read the
// same on the 4-bit display at any brightness. Pure and deterministic, so tests can check the pixels.

/** 5 x 7 glyphs; '#' is lit. A plain (unslashed) zero reads best on a timer. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '0': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ':': ['.', '.', '#', '.', '#', '.', '.'],
};

export const GLYPH_ROWS = 7;
/** Each font cell becomes an 8 x 8 block: digits are 40 x 56 px, about twice a text line. */
export const SCALE = 8;

export function textWidthCells(text: string): number {
  let cells = 0;
  [...text].forEach((ch, i) => {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`No large glyph for ${JSON.stringify(ch)}`);
    cells += glyph[0].length + (i ? 1 : 0);
  });
  return cells;
}

/**
 * Render `text` (digits and ':') centred in a width x height Gray8 buffer (row-major, one byte per pixel).
 * Throws when the text cannot fit, so a layout mistake fails in tests rather than clipping on glasses.
 */
export function renderDigits(text: string, width: number, height: number, scale = SCALE): Uint8Array {
  const pixels = new Uint8Array(width * height);
  const textWidth = textWidthCells(text) * scale;
  const textHeight = GLYPH_ROWS * scale;
  if (textWidth > width || textHeight > height) throw new Error(`"${text}" does not fit ${width} x ${height}`);
  let left = Math.floor((width - textWidth) / 2);
  const top = Math.floor((height - textHeight) / 2);
  for (const ch of text) {
    const glyph = GLYPHS[ch];
    glyph.forEach((row, gy) => {
      [...row].forEach((cell, gx) => {
        if (cell !== '#') return;
        for (let dy = 0; dy < scale; dy++) {
          const y = top + gy * scale + dy;
          pixels.fill(255, y * width + left + gx * scale, y * width + left + (gx + 1) * scale);
        }
      });
    });
    left += (glyph[0].length + 1) * scale;
  }
  return pixels;
}
