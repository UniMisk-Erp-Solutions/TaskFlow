import { useEffect, useState } from 'react';

/**
 * The dashboard top bar stays pinned while the page scrolls on tablets and desktops (CSS: position sticky).
 * Returns the bar's classes: `is-scrolled` once the page has moved (a stronger glass look).
 * On phones the bar is part of the page instead (index.css) and simply scrolls away with it.
 */
export function useStickyHeader() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 4);
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update); };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return `tf-subnav${scrolled ? ' is-scrolled' : ''}`;
}
