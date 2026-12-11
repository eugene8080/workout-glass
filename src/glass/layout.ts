// Glasses geometry, from Workout Glass 0.2.1 (proven on G2), with the 1.1.1 set list, the 1.1.2 hint and the 1.1.3 top-centre
// timer.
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
// The top row: first ink starts below the 20px guide tile; two full 27px lines still end above y72, so the
// clear centre (y 72-216) stays empty.
const TOP = 16;
/**
 * 1.1.3: the running timer is at the TOP CENTRE, centred on the display's centre line (x 288). The developer on
 * G2: "the REST and Hold timers should be in the middle top. they are not obvious enough on the top right
 * corner". Line 1 "REST 01:27" (or "L ELAPSED 00:45", "DONE"), line 2 its end time "End 12:36:18". The box is
 * as wide as the widest line it can show, measured in the G2 font ("R ELAPSED 100:00" 159 px, 1.1.8; before that
 * "R HOLD 100:00" 127 px and a 136 px box; "End 00:00:00" 118 px), so the corners beside it keep as much room as
 * possible.
 */
export const TIMER_WIDTH = 162;
export const TIMER_BOX: Rectangle = { x: DISPLAY.width / 2 - TIMER_WIDTH / 2, y: TOP, width: TIMER_WIDTH, height: 2 * LINE_HEIGHT };
/** Top left: the exercise and "Set 3/4", up to the timer's left edge; a longer name is cut with an ellipsis. */
export const TOP_LEFT: Rectangle = { x: 8, y: TOP, width: TIMER_BOX.x - 8, height: 2 * LINE_HEIGHT };
/**
 * Top right (1.1.3): the gym clock on line 1 ("Gym 12:34"; "WORKOUT GLASS" before the gym starts), the workout
 * name on line 2 ("Rest day" on a rest day), from the timer's right edge to the right inset, right-aligned.
 */
export const TOP_RIGHT: Rectangle = { x: TIMER_BOX.x + TIMER_BOX.width, y: TOP, width: DISPLAY.width - TIMER_RIGHT_INSET - (TIMER_BOX.x + TIMER_BOX.width), height: 2 * LINE_HEIGHT };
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

/**
 * 1.1.2: the gesture hint ("[hold] done"), one line at the bottom centre, on the corners' bottom line (y 245-272).
 * It spans the gap between the set list (ends at x 144) and the bottom-right corner (starts at x 384), and
 * lies below the clear centre (which ends at y 216). Its text is centred on the display's centre line (x 288)
 * where it fits; see hintLine() in panels.ts.
 */
export const HINT_LINE: Rectangle = { x: CENTRAL_EXCLUSION.x, y: BOTTOM - LINE_HEIGHT, width: BOTTOM_RIGHT.x - CENTRAL_EXCLUSION.x, height: LINE_HEIGHT };

/**
 * The panels, in container order: timer at the top centre (captures input), top left, set list, bottom right,
 * top right (gym clock and workout; until 1.1.2 the gym clock line under the timer), hint.
 */
export const WORKOUT_CORNERS: readonly Rectangle[] = [TIMER_BOX, TOP_LEFT, SET_LIST, BOTTOM_RIGHT, TOP_RIGHT, HINT_LINE];
/** Indexes in WORKOUT_CORNERS. */
export const TIMER_PANEL = 0;
export const TOP_RIGHT_PANEL = 4;
export const HINT_PANEL = 5;
/** Panels drawn right-aligned against the right inset. */
export const RIGHT_ALIGNED: readonly number[] = [3, 4];
/** Panels whose lines are each centred in their box (the timer, on x 288). */
export const CENTRED: readonly number[] = [0];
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
export function rightAlignedNativeText(content: string, width = TOP_RIGHT.width): string {
  return content.split('\n').map(line => {
    if (getTextWidth(line) > width) throw new Error('Native line exceeds corner width');
    let padded = line;
    while (getTextWidth(` ${padded}`) <= width) padded = ` ${padded}`;
    return padded;
  }).join('\n');
}

/**
 * 1.1.3: centre each line in a box of `width`, with leading spaces (SDK 0.0.16 has no alignment flag). The
 * number of spaces is the one that puts the middle of the line nearest the middle of the box, measured with
 * the vendor's LVGL advances and kerning; the line never runs past the box. A space is 5 px, so a line is at
 * most 2.5 px off centre. Empty lines stay empty.
 */
export function centredNativeText(content: string, width = TIMER_BOX.width): string {
  return content.split('\n').map(line => {
    if (!line) return line;
    const textWidth = getTextWidth(line);
    if (textWidth > width) throw new Error('Native line exceeds its box width');
    const ideal = (width - textWidth) / 2;
    let best = line, bestMiss = ideal;
    for (let n = 1; ; n++) {
      const padded = ' '.repeat(n) + line;
      if (getTextWidth(padded) > width) break;
      const miss = Math.abs(getTextWidth(padded) - textWidth - ideal);
      if (miss < bestMiss) { best = padded; bestMiss = miss; }
    }
    return best;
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
