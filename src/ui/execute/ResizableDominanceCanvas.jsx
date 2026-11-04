import { useEffect, useRef, useState } from 'react';
import t from '../shared/tokens.js';

const MIN_HEIGHT = 240;
const MAX_HEIGHT = 1200;
const DEFAULT_HEIGHT = 440;
const PREF = 'sd.dominanceCanvasHeight';
const clamp = value => Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, value));

export default function ResizableDominanceCanvas({ children, palette }) {
  const [height, setHeight] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(PREF));
      if (Number.isFinite(saved) && saved >= MIN_HEIGHT) return clamp(saved);
    } catch { /* Storage is optional. */ }
    return DEFAULT_HEIGHT;
  });
  const drag = useRef(null);
  useEffect(() => { try { localStorage.setItem(PREF, String(height)); } catch { /* Storage is optional. */ } }, [height]);
  const buttonStyle = {
    border: `1px solid ${palette.border}`, borderRadius: t.radius.sm,
    background: palette.surface, color: palette.text, padding: '4px 8px',
    fontSize: t.fontSize.xs, cursor: 'pointer',
  };

  return <div data-testid="dominance-diagram" style={{ height, marginTop: 4, display: 'flex', flexDirection: 'column',
    flexShrink: 0,
    border: `1px solid ${palette.border}`, borderRadius: t.radius.md, overflow: 'hidden' }}>
    <div role="group" aria-label="Diagram height" style={{ flexShrink: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6,
      padding: '4px 8px', borderBottom: `1px solid ${palette.border}`, background: palette.surfaceAlt }}>
      <span style={{ color: palette.textMuted, fontSize: t.fontSize.xs, marginRight: 'auto' }}>Diagram height</span>
      <button type="button" aria-label="Make diagram shorter" disabled={height <= MIN_HEIGHT}
        onClick={() => setHeight(value => clamp(value - 120))} style={buttonStyle}>Shorter</button>
      <button type="button" aria-label="Make diagram taller" disabled={height >= MAX_HEIGHT}
        onClick={() => setHeight(value => clamp(value + 120))} style={buttonStyle}>Taller</button>
      <button type="button" aria-label="Reset diagram height" disabled={height === DEFAULT_HEIGHT}
        onClick={() => setHeight(DEFAULT_HEIGHT)} style={buttonStyle}>Reset</button>
    </div>
    {/* Clip the canvas to its slot so it can never spill over (and hide)
        the drag handle below. */}
    <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>{children}</div>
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
      style={{ flexShrink: 0, minHeight: 32, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', userSelect: 'none',
        cursor: 'row-resize', touchAction: 'none', background: palette.surfaceAlt, borderTop: `1px solid ${palette.border}` }}>
      <span aria-hidden="true" style={{ width: 44, borderTop: `3px double ${palette.textMuted}` }} />
      <span style={{ color: palette.textMuted, fontSize: t.fontSize.xs }}>Drag to resize diagram</span>
    </div>
  </div>;
}
