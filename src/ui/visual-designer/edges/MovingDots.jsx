import { useEffect, useRef } from 'react';
import { registerPipeDots } from './pipeDotAnimator.js';

// Dots travelling along an SVG path during replay, moved by the shared
// animation loop in pipeDotAnimator.js (no React render per frame).
// `speed` is px/second along the path (negative runs backwards); dots
// freeze while `playing` is false. Used by CausalLinkEdge for the links of
// the loop currently in charge.
export default function MovingDots({ d, speed, playing, color, width = 4, gap = 18, testId, opacity }) {
  const ref = useRef(null);
  const handleRef = useRef(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const h = registerPipeDots(ref.current);
    handleRef.current = h;
    return () => { h.dispose(); handleRef.current = null; };
  }, []);
  useEffect(() => {
    handleRef.current?.update({ speed, playing: !!playing });
  }, [speed, playing]);
  return (
    <path
      ref={ref} d={d} fill="none" pointerEvents="none" data-testid={testId}
      stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={`0.1 ${gap}`}
      style={opacity != null ? { opacity } : undefined}
    />
  );
}
