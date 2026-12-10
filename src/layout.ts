// Glasses page geometry and text fitting. Pure; uses the firmware font metrics from @evenrealities/pretext.
//
// Right-edge correction (carried over from Workout Glass 0.2.x, checked on real G2 glasses): no container
// ends closer than RIGHT_INSET px to the 576 px edge, and right-aligned text is padded with whole native
// spaces measured with the firmware's own advances and kerning, because SDK 0.0.16 text has no alignment
// option. Every line is cut to its container width with pxTruncate so the firmware never wraps or scrolls.
import { getTextWidth, pxTruncate } from '@evenrealities/pretext';

export type Rect = Readonly<{ x: number; y: number; width: number; height: number }>;

export const DISPLAY = { width: 576, height: 288 } as const;
export const LINE_HEIGHT = 27;
export const RIGHT_INSET = 8;
export const LEFT_MARGIN = 8;
/** Text brightness levels (SDK textColor 0-4). 0 and 1 are avoided: too dim to rely on. */
export const BRIGHT = 4;
export const MID = 3;
export const DIM = 2;

export interface TextSlot {
  id: number;
  name: string;
  rect: Rect;
  /** Maximum number of lines; the container height holds exactly this many. */
  lines: number;
  align: 'left' | 'right';
  color: number;
  /** Exactly one text slot per page captures input. */
  capture: boolean;
}

export interface ImageSlot {
  id: number;
  name: string;
  rect: Rect;
}

export interface PageSpec {
  kind: 'standard' | 'rest';
  texts: readonly TextSlot[];
  image: ImageSlot | null;
}

const HEAD_Y = 12;
const FOOT_Y = 246;
const FULL_WIDTH = DISPLAY.width - LEFT_MARGIN - RIGHT_INSET;

function slot(id: number, name: string, x: number, y: number, width: number, lines: number,
  align: TextSlot['align'], color: number, capture = false): TextSlot {
  return { id, name, rect: { x, y, width, height: lines * LINE_HEIGHT }, lines, align, color, capture };
}

const headLeft = slot(1, 'wg-head', LEFT_MARGIN, HEAD_Y, 368, 1, 'left', MID);
const headRight = slot(2, 'wg-status', 384, HEAD_Y, DISPLAY.width - 384 - RIGHT_INSET, 1, 'right', MID);
const foot = slot(4, 'wg-hint', LEFT_MARGIN, FOOT_Y, FULL_WIDTH, 1, 'left', DIM);

/** Home, set, menu, finish and message screens: header, status, a six-line body and a hint line. */
export const STANDARD_PAGE: PageSpec = {
  kind: 'standard',
  texts: [headLeft, headRight, slot(3, 'wg-body', LEFT_MARGIN, 52, FULL_WIDTH, 6, 'left', BRIGHT, true), foot],
  image: null,
};

/** Big countdown digits for the rest screen (see digits.ts for the bitmap size). */
export const REST_DIGITS: Rect = { x: 184, y: 50, width: 208, height: 64 };

/** Rest screen: the same header and hint, a large countdown image, and a three-line body below it. */
export const REST_PAGE: PageSpec = {
  kind: 'rest',
  texts: [headLeft, headRight, slot(3, 'wg-body', LEFT_MARGIN, 132, FULL_WIDTH, 3, 'left', BRIGHT, true), foot],
  image: { id: 5, name: 'wg-digits', rect: REST_DIGITS },
};

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** Geometry guard run by tests and before every mount: inside the canvas, right inset kept, no overlap. */
export function assertPage(page: PageSpec): void {
  const rects: Rect[] = [...page.texts.map(t => t.rect), ...(page.image ? [page.image.rect] : [])];
  for (const r of rects) {
    if (![r.x, r.y, r.width, r.height].every(Number.isSafeInteger) || r.x < 0 || r.y < 0 || r.width <= 0 || r.height <= 0 ||
        r.y + r.height > DISPLAY.height || r.x + r.width > DISPLAY.width - RIGHT_INSET) {
      throw new Error('Container must fit the display inside the right-edge inset');
    }
  }
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    // An image container erases text beneath it, even where its pixels are blank.
    if (intersects(rects[i], rects[j])) throw new Error('Containers overlap');
  }
  if (page.texts.filter(t => t.capture).length !== 1) throw new Error('Exactly one text container must capture input');
  if (page.image && (page.image.rect.width < 20 || page.image.rect.width > 288 || page.image.rect.height < 20 || page.image.rect.height > 144)) {
    throw new Error('SDK 0.0.16 image containers are 20-288 x 20-144 px');
  }
}

/** pxTruncate can overshoot a budget smaller than the ellipsis; keep one pixel of slack as 0.2.x did. */
export function fitLine(line: string, width: number): string {
  const budget = width - 1;
  if (getTextWidth(line) <= budget) return line;
  const cut = pxTruncate(line, budget);
  return getTextWidth(cut) <= budget ? cut : '';
}

/** Pad a single line with leading spaces so it ends at the container's right edge. */
export function rightAlign(line: string, width: number): string {
  const fitted = fitLine(line, width);
  let padded = fitted;
  while (getTextWidth(` ${padded}`) <= width - 1) padded = ` ${padded}`;
  return padded;
}

/** Final container content: at most `lines` lines, each fitted (and aligned) to the container width. */
export function fitSlot(slotSpec: TextSlot, lines: readonly string[]): string {
  const kept = lines.slice(0, slotSpec.lines).map(line => line.replace(/\n/g, ' '));
  const fitted = kept.map(line => slotSpec.align === 'right' ? rightAlign(line, slotSpec.rect.width) : fitLine(line, slotSpec.rect.width));
  // An empty container still needs one character: some firmware builds ignore empty content.
  const text = fitted.join('\n').replace(/\s+$/, '');
  return text || ' ';
}
