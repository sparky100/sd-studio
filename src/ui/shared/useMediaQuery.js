import { useState, useEffect } from 'react';

// Subscribes to a CSS media query string (e.g. '(max-width: 640px)') and
// re-renders on change. SSR-safe: defaults to false when `window` is absent.
export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

// Touch-target sizing should key off *input type*, not viewport width — a
// tablet (or a touch-capable laptop) sits at desktop-ish widths and gets
// the desktop layout, but still has a finger, not a mouse, doing the
// tapping. Every existing isMobile check in this app is width-only
// (breakpoints.mobile, 640px), which is right for *layout* decisions
// (how much fits on screen) but wrong for *hit-area* decisions (how
// precisely the input device can target something) — those are this
// hook's job. `(pointer: coarse)` is true for touch/stylus, false for
// mouse/trackpad, independent of screen size.
export function useCoarsePointer() {
  return useMediaQuery('(pointer: coarse)');
}
