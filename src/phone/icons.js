// One shared set of thin-stroke line icons for arrows and chevrons, used by every style.
//
// Why inline SVG and not text glyphs (‹ › ▾): a glyph's weight and size follow whichever font the
// active style loads, and many fonts lack the glyph, so the browser falls back to another face.
// An inline SVG draws the same 1.5 px line in every style and takes its colour from the
// surrounding text through stroke="currentColor".
//
// CSS pseudo-elements (::before/::after) cannot hold inline SVG, so styles.css carries the same
// path data as mask images (--icon-chevron-* in :root). tools/icons.test.mjs fails if the two drift.

/** Path data on a 24 x 24 grid. Chevrons are 7 units wide and 14 tall, like the reference "›". */
export const ICON_PATHS = Object.freeze({
  "chevron-right": "M9 5l7 7-7 7",
  "chevron-left": "M15 5l-7 7 7 7",
  "chevron-down": "M5 9l7 7 7-7",
  "chevron-up": "M5 15l7-7 7 7",
  "arrow-left": "M19 12H5M11 5l-7 7 7 7",
});

export const ICON_NAMES = Object.freeze(Object.keys(ICON_PATHS));

// Class names reach the markup unescaped, so accept only plain CSS class tokens.
const CLASS_TOKENS = /^[A-Za-z_][\w-]*( [A-Za-z_][\w-]*)*$/;

/**
 * Returns the SVG markup for one icon.
 *
 * @param {keyof typeof ICON_PATHS} name  Icon to draw.
 * @param {{ className?: string, label?: string }} [opts]
 *   className: extra classes, e.g. "icon-inline" for an icon that sits inside a line of text.
 *   label: accessible name. Leave it empty when the icon is decoration next to visible text or
 *   inside a control that already has an aria-label; the icon is then hidden from screen readers.
 * @returns {string}
 */
export function icon(name, { className = "", label = "" } = {}) {
  const d = ICON_PATHS[name];
  if (!d) throw new Error(`icon(): unknown icon "${name}". Known: ${ICON_NAMES.join(", ")}`);
  if (className && !CLASS_TOKENS.test(className)) throw new Error(`icon(): invalid className "${className}"`);
  const cls = `icon icon-${name}${className ? ` ${className}` : ""}`;
  // A label is text content of an attribute, so escape the characters that would end it.
  const a11y = label
    ? `role="img" aria-label="${String(label).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"`
    : `aria-hidden="true"`;
  // width/height/stroke attributes are fallbacks; .icon in styles.css sets the real size and stroke.
  // focusable="false" stops old Edge/IE giving the SVG its own tab stop.
  return `<svg class="${cls}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${a11y} focusable="false"><path d="${d}"/></svg>`;
}
