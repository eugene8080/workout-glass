// Glasses geometry, from Workout Glass 0.2.1 (proven on G2), with the 1.1.1 set list and the 1.1.2 hint.
import { getTextWidth } from '@evenrealities/pretext';

export type Rectangle = Readonly<{ x: number; y: number; width: number; height: number }>;
export const DISPLAY = { width: 576, height: 288 } as const;
// Keep the middle half of each display axis free of app-owned containers: the wearer looks through it.
export const CENTRAL_EXCLUSION: Rectangle = { x: 144, y: 72, width: 288, height: 144 };
/** Right-edge correction: on G2 the last columns can clip, so nothing is drawn in the right 8 px. */
export const TIMER_RIGHT_INSET = 8;
/**
 * Line pitch of the G2 firmware font: 0.2.1 fitted two full lines in a 54 px corner, and the simulator's
 * framebuffer shows the two lines of a corner 27 px apart (first line's glyphs at y 23-37, second at 50-64).
 */
export const LINE_HEIGHT = 27;
// First ink starts below the 20px guide tile; two full 27px lines still end above y72.
export const TIMER_CORNER: Rectangle = { x: 384, y: 16, width: DISPLAY.width - 384 - TIMER_RIGHT_INSET, height: 2 * LINE_HEIGHT };
export const TOP_LEFT: Rectangle = { x: 8, y: 16, width: 224, height: 2 * LINE_HEIGHT };
/** Lower edge of the bottom corners, as in 0.2.1 (y 218 + 54). */
const BOTTOM = 272;

/**
 * 1.1.1: the set list, one short line per set ("- 5 x 60kg"), in the bottom-left corner: its text is anchored
 * to the bottom (the last line level with the bottom-right corner's last line) and grows upward, at most to
 * just under the top-left lines: 7 lines, left of the clear centre (x 8-144), so nothing enters the centre.
 * The developer chose short lines with the centre clear on 2026-12-10, and the bottom anchoring after his
 * first look at it ("sets are supposed to be in the left bottom corner").
 */
export const SET_LIST_LINES = 7;
export const SET_LIST: Rectangle = { x: 8, y: BOTTOM - SET_LIST_LINES * LINE_HEIGHT, width: CENTRAL_EXCLUSION.x - 8, height: SET_LIST_LINES * LINE_HEIGHT };
export const BOTTOM_RIGHT: Rectangle = { x: 384, y: BOTTOM - 2 * LINE_HEIGHT, width: 168, height: 2 * LINE_HEIGHT };
/** 1.1.1: the gym clock moved from the bottom-left corner to its own line right under the rest timer, right of the centre. */
export const GYM_LINE: Rectangle = { x: CENTRAL_EXCLUSION.x + CENTRAL_EXCLUSION.width, y: TIMER_CORNER.y + TIMER_CORNER.height + 2,
  width: DISPLAY.width - TIMER_RIGHT_INSET - (CENTRAL_EXCLUSION.x + CENTRAL_EXCLUSION.width), height: LINE_HEIGHT };

/**
 * 1.1.2: the gesture hint ("[hold] done"), one line at the bottom centre, on the corners' bottom line (y 245-272).
 * It spans the gap between the set list (ends at x 144) and the bottom-right corner (starts at x 384), and
 * lies below the clear centre (which ends at y 216). Its text is centred on the display's centre line (x 288)
 * where it fits; see hintLine() in panels.ts.
 */
export const HINT_LINE: Rectangle = { x: CENTRAL_EXCLUSION.x, y: BOTTOM - LINE_HEIGHT, width: BOTTOM_RIGHT.x - CENTRAL_EXCLUSION.x, height: LINE_HEIGHT };

/** The panels, in container order: timer (captures input), top left, set list, bottom right, gym clock, hint. */
export const WORKOUT_CORNERS: readonly Rectangle[] = [TIMER_CORNER, TOP_LEFT, SET_LIST, BOTTOM_RIGHT, GYM_LINE, HINT_LINE];
/** Index of the hint panel in WORKOUT_CORNERS. */
export const HINT_PANEL = 5;
/** Panels drawn right-aligned against the right inset. */
export const RIGHT_ALIGNED: readonly number[] = [0, 3, 4];
/**
 * Text brightness of the hint (SDK 0.0.14+ textColor, 0 to 4; every other panel keeps the device default 4).
 * At rest the hint is one step dimmer than the workout text; a single press flashes it at full brightness.
 */
export const HINT_BRIGHTNESS = { rest: 3, flash: 4 } as const;
export const PANEL_LINES: readonly number[] = WORKOUT_CORNERS.map(rect => Math.floor(rect.height / LINE_HEIGHT));

/** SDK 0.0.16 has no alignment flag: fit each line using the vendor's LVGL advances/kerning.
 * Keep one fixed container and text-only ticks; a whole native space leaves at most 4px slack.
 * Advance width is not the last illuminated glyph pixel; simulator evidence measures that separately.
 */
export function rightAlignedNativeText(content: string, width = TIMER_CORNER.width): string {
  return content.split('\n').map(line => {
    if (getTextWidth(line) > width) throw new Error('Native timer line exceeds corner width');
    let padded = line;
    while (getTextWidth(` ${padded}`) <= width) padded = ` ${padded}`;
    return padded;
  }).join('\n');
}

export function intersects(a: Rectangle, b: Rectangle): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

/** Guard geometry before an SDK mount/rebuild, independently of rendered glyph pixels. */
export function assertClearCenter(containers: readonly Rectangle[]): void {
  for (const rect of containers) {
    assertFits(rect);
    if (intersects(rect, CENTRAL_EXCLUSION)) throw new Error('Native container intersects CENTRAL_EXCLUSION');
  }
}

function assertFits(rect: Rectangle): void {
  if (![rect.x, rect.y, rect.width, rect.height].every(Number.isSafeInteger) || rect.x < 0 || rect.y < 0 ||
      rect.width <= 0 || rect.height <= 0 || rect.x + rect.width > DISPLAY.width - TIMER_RIGHT_INSET ||
      rect.y + rect.height > DISPLAY.height) {
    throw new Error('Native container must fit the 576x288 display inside the right inset');
  }
}

/** The workout page: every panel fits, keeps the centre clear, and no two panels overlap. */
export function assertWorkoutLayout(rects: readonly Rectangle[] = WORKOUT_CORNERS): void {
  rects.forEach((rect, i) => {
    assertClearCenter([rect]);
    rects.forEach((other, j) => { if (j > i && intersects(rect, other)) throw new Error('Native containers overlap'); });
  });
}
assertWorkoutLayout();
