import { useEffect, useState } from 'react';

const PHONE = '(max-width: 760px)';
const STEP = 8; // ignore tiny scroll jitters

/**
 * The dashboard top bar stays pinned while the page scrolls (CSS: position sticky).
 * Returns the bar's classes: `is-scrolled` once the page has moved (a stronger glass look), and on phones
 * `is-hidden` while scrolling down, so the bar slides away and comes back as soon as the person scrolls up.
 */
export function useStickyHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const phone = window.matchMedia(PHONE);
    let last = window.scrollY;
    let frame = 0;

    const update = () => {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      setScrolled(y > 4);
      if (!phone.matches || y < 80) { setHidden(false); last = y; return; }
      if (y > last + STEP) { setHidden(true); last = y; }
      else if (y < last - STEP) { setHidden(false); last = y; }
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    const onResize = () => { if (!phone.matches) setHidden(false); };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    phone.addEventListener?.('change', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll);
      phone.removeEventListener?.('change', onResize);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return `tf-subnav${scrolled ? ' is-scrolled' : ''}${hidden ? ' is-hidden' : ''}`;
}
