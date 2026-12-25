/**
 * The whole site is drawn 8% smaller (index.css: `zoom: var(--tf-zoom)` on <html>). Mouse positions, window sizes and
 * getBoundingClientRect() are in real screen pixels, but lengths written into styles get the zoom applied again, so
 * code that turns a screen measurement into a style length divides by the zoom first.
 * Browsers without CSS zoom show the site at full size, and this returns 1.
 */
export function uiZoom() {
  try {
    const z = Number.parseFloat(getComputedStyle(document.documentElement).zoom);
    return z > 0 ? z : 1;
  } catch {
    return 1;
  }
}

/** A length in screen pixels as the CSS pixels to write into a style. */
export const toCssPx = (px) => px / uiZoom();
