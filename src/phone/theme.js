// Appearance: light or dark mode, and a style (colours + fonts). Both are per device. The CSS keys off two
// attributes on <html>: data-mode (light|dark, always resolved, even for "auto") and data-style.
//
// Port note: the original fetched each style's fonts from Google Fonts. Workout Glass makes no network
// requests, so the same font families are bundled with the app (fonts.css, from the @fontsource packages,
// SIL Open Font License) and the browser loads each face only when a style uses it.
import { deviceGet, deviceSet } from "./device.js";

const KEY = "appearance";

// The first entry is the default for a device with no saved choice (see DEFAULT_STYLE).
export const STYLES = [
  {
    // Work Sans, black and white, uppercase titles, small grey section labels, hairline dividers. Colour is
    // kept only where it carries data (left/right, status).
    id: "mono", name: "Mono", blurb: "Black and white with thin lines. Quiet and clean.",
    display: "Work Sans", text: "Work Sans",
    swatch: { light: ["#ffffff", "#111111", "#8e8e8e"], dark: ["#2a2a2a", "#ffffff", "#8e8e8e"] },
  },
  {
    id: "clinic", name: "Clinic", blurb: "Clean blue on warm grey. The original.",
    display: "Barlow Condensed", text: "System font",
    swatch: { light: ["#f6f5f2", "#2a78d6", "#eb6834"], dark: ["#111110", "#3987e5", "#d95926"] },
  },
  {
    id: "recovery", name: "Recovery", blurb: "Soft sage green with rounded type. Calm.",
    display: "Outfit", text: "Nunito Sans",
    swatch: { light: ["#f3f5f1", "#2f7d4f", "#a3478f"], dark: ["#0f140f", "#5cc48a", "#d98bc7"] },
  },
];
// Chalk, Track and High contrast were removed from the original app on purpose; a saved id that is not in
// STYLES opens in DEFAULT_STYLE and keeps its light, dark or auto choice.

export const DEFAULT_STYLE = "mono";

export function loadAppearance() {
  const fallback = { mode: "auto", style: DEFAULT_STYLE };
  const saved = deviceGet(KEY);
  if (!saved || typeof saved !== "object") return fallback;
  return {
    mode: ["auto", "light", "dark"].includes(saved.mode) ? saved.mode : fallback.mode,
    style: STYLES.some((s) => s.id === saved.style) ? saved.style : fallback.style,
  };
}

export function saveAppearance(a) {
  deviceSet(KEY, { mode: a.mode, style: a.style });
  applyAppearance(a);
}

function prefersDark() {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

export function applyAppearance(a = loadAppearance()) {
  const root = document.documentElement;
  const dark = a.mode === "dark" || (a.mode === "auto" && prefersDark());
  root.dataset.mode = dark ? "dark" : "light";
  root.dataset.style = a.style;
  // The browser bar follows the page background.
  const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { if (bg) m.setAttribute("content", bg); });
}

/** Kept for the original call site: every style's fonts are bundled, so there is nothing to fetch. */
export function loadAllStyleFonts() {}

export function watchAppearance() {
  applyAppearance();
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => applyAppearance());
}
