// Glasses geometry, from Workout Glass 0.2.1 (proven on G2).
import { getTextWidth } from '@evenrealities/pretext';

export type Rectangle = Readonly<{ x: number; y: number; width: number; height: number }>;
export const DISPLAY = { width: 576, height: 288 } as const;
// Keep the middle half of each display axis free of app-owned containers: the wearer looks through it.
export const CENTRAL_EXCLUSION: Rectangle = { x: 144, y: 72, width: 288, height: 144 };
/** Right-edge correction: on G2 the last columns can clip, so nothing is drawn in the right 8 px. */
export const TIMER_RIGHT_INSET = 8;
// First ink starts below the 20px guide tile; two full 27px lines still end above y72.
export const TIMER_CORNER: Rectangle = { x: 384, y: 16, width: DISPLAY.width - 384 - TIMER_RIGHT_INSET, height: 54 };

/** The four corner panels: top right (timer, captures input), top left, bottom left, bottom right. */
export const WORKOUT_CORNERS: readonly Rectangle[] = [TIMER_CORNER,
  { x: 8, y: 16, width: 224, height: 54 },
  // Keep lower text wholly outside the minimum 20px image tiles: even blank image pixels erase descenders.
  { x: 24, y: 218, width: 208, height: 54 },
  { x: 384, y: 218, width: 168, height: 54 }];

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
    if (![rect.x, rect.y, rect.width, rect.height].every(Number.isSafeInteger) || rect.x < 0 || rect.y < 0 ||
        rect.width <= 0 || rect.height <= 0 || rect.x + rect.width > DISPLAY.width - TIMER_RIGHT_INSET ||
        rect.y + rect.height > DISPLAY.height) {
      throw new Error('Native container must fit the 576x288 display inside the right inset');
    }
    if (intersects(rect, CENTRAL_EXCLUSION)) throw new Error('Native container intersects CENTRAL_EXCLUSION');
  }
}
assertClearCenter(WORKOUT_CORNERS);
