import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Right-click menu, portal-rendered and clamped to the viewport.
// items: [{ label, onClick, danger? } | 'divider']
export default function ContextMenu({ x, y, items, onClose }) {
  const { C: d } = useTheme();
  const ref = useRef(null);
  const [pos, setPos] = useState({ x, y, visible: false });

  useEffect(() => {
    function onDocClick(e) { if (!ref.current || !ref.current.contains(e.target)) onClose(); }
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('mousedown', onDocClick);
    // Touch browsers can lag a beat before firing the synthetic mousedown
    // that follows a tap — listen for touchstart too so tapping outside
    // the menu dismisses it just as promptly as a click does.
    document.addEventListener('touchstart', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('touchstart', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clampedX = Math.min(x, window.innerWidth - rect.width - 8);
    const clampedY = Math.min(y, window.innerHeight - rect.height - 8);
    setPos({ x: Math.max(8, clampedX), y: Math.max(8, clampedY), visible: true });
  }, [x, y]);

  return createPortal(
    <div
      ref={ref}
      onContextMenu={e => e.preventDefault()}
      style={{
        position: 'fixed', top: pos.y, left: pos.x, minWidth: '170px',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        boxShadow: t.shadow.lg, zIndex: 1000, padding: '4px 0',
        opacity: pos.visible ? 1 : 0, fontFamily: t.fontFamily,
      }}
    >
      {items.map((item, i) => item === 'divider'
        ? <div key={`d${i}`} style={{ height: '1px', background: d.border, margin: '4px 0' }} />
        : (
          <button
            key={item.label}
            onClick={() => { item.onClick(); onClose(); }}
            style={{
              display: 'flex', alignItems: 'center', width: '100%', textAlign: 'left', padding: '10px 14px', minHeight: '44px',
              boxSizing: 'border-box', background: 'none', border: 'none', cursor: 'pointer',
              fontSize: t.fontSize.sm, color: item.danger ? d.danger : d.text,
            }}
          >{item.label}</button>
        ),
      )}
    </div>,
    document.body,
  );
}
