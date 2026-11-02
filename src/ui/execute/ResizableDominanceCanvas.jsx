import { useEffect, useRef, useState } from 'react';
import t from '../shared/tokens.js';

const MIN_HEIGHT = 240;
const MAX_HEIGHT = 1200;
const PREF = 'sd.dominanceCanvasHeight';
const clamp = value => Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, value));

export default function ResizableDominanceCanvas({ children, palette }) {
  const [height, setHeight] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(PREF));
      if (Number.isFinite(saved) && saved >= MIN_HEIGHT) return clamp(saved);
    } catch { /* Storage is optional. */ }
    return 440;
  });
  const drag = useRef(null);
  useEffect(() => { try { localStorage.setItem(PREF, String(height)); } catch { /* Storage is optional. */ } }, [height]);

  return <div data-testid="dominance-diagram" style={{ height, marginTop: 4, display: 'flex', flexDirection: 'column',
    border: `1px solid ${palette.border}`, borderRadius: t.radius.md, overflow: 'hidden' }}>
    <div style={{ flex: 1, minHeight: 0 }}>{children}</div>
    <div role="separator" tabIndex={0} aria-label="Resize dominance canvas" aria-orientation="horizontal"
      aria-valuemin={MIN_HEIGHT} aria-valuemax={MAX_HEIGHT} aria-valuenow={height}
      aria-valuetext={`${height} pixels`} title="Drag to resize, or use Up and Down arrows"
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        drag.current = { y: event.clientY, height };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={event => {
        if (drag.current) setHeight(clamp(drag.current.height + event.clientY - drag.current.y));
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const delta = event.key === 'ArrowDown' ? 40 : event.key === 'ArrowUp' ? -40 : 0;
        if (delta || event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          setHeight(value => event.key === 'Home' ? MIN_HEIGHT : event.key === 'End' ? MAX_HEIGHT : clamp(value + delta));
        }
      }}
      style={{ flexShrink: 0, minHeight: 24, display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'row-resize', touchAction: 'none', background: palette.surfaceAlt, borderTop: `1px solid ${palette.border}` }}>
      <span aria-hidden="true" style={{ width: 44, borderTop: `3px double ${palette.textMuted}` }} />
    </div>
  </div>;
}
