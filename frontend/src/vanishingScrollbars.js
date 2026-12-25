// Vanishing scrollbars, app-wide: every scrollable area keeps its scrollbar invisible until it scrolls, shows it while
// scrolling and fades it out shortly after, like the sidebar. One listener covers everything (scroll events don't
// bubble, but they can be caught on the way down). index.css draws the thumb only on elements marked `tf-scrolling`.
const HIDE_AFTER_MS = 900;
const timers = new WeakMap();

function onScroll(event) {
  const el = event.target === document ? document.documentElement : event.target;
  if (!(el instanceof Element)) return;
  el.classList.add('tf-scrolling');
  clearTimeout(timers.get(el));
  timers.set(el, setTimeout(() => el.classList.remove('tf-scrolling'), HIDE_AFTER_MS));
}

export function installVanishingScrollbars() {
  if (typeof document === 'undefined' || document.documentElement.dataset.vanishingScrollbars) return;
  document.documentElement.dataset.vanishingScrollbars = 'on';
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
}
