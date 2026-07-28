import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Click-the-edge popover for editing a causal link — polarity selection and
// delete, without going through the node/pane right-click context menu.
// Portal-rendered and clamped to the viewport, same pattern as
// ContextMenu.jsx (fixed position, dismiss on outside click / Escape).
export default function CausalLinkEditPopover({ x, y, polarity, onSetPolarity, onDelete, onClose }) {
  const { C: d } = useTheme();
  const ref = useRef(null);
  const [pos, setPos] = useState({ x, y, visible: false });

  useEffect(() => {
    function onDocClick(e) { if (!ref.current || !ref.current.contains(e.target)) onClose(); }
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('mousedown', onDocClick);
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

  const polarityBtnStyle = active => ({
    flex: 1, padding: '6px 0', borderRadius: t.radius.sm, cursor: 'pointer',
    background: active ? d.accent : 'none',
    color: active ? d.accentText : d.text,
    border: `1px solid ${active ? d.accent : d.border}`,
    fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold,
  });

  return createPortal(
    <div
      ref={ref}
      className="nodrag nopan"
      onContextMenu={e => e.preventDefault()}
      style={{
        position: 'fixed', top: pos.y, left: pos.x, width: '160px',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        boxShadow: t.shadow.lg, zIndex: 1000, padding: t.space.sm,
        opacity: pos.visible ? 1 : 0, fontFamily: t.fontFamily,
      }}
    >
      <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.xs, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        Causal link
      </div>
      <div style={{ display: 'flex', gap: t.space.xs, marginBottom: t.space.sm }}>
        <button
          style={polarityBtnStyle(polarity === '+')}
          onClick={() => onSetPolarity('+')}
          title="Positive: increases the target" aria-label="Set polarity positive"
        >+</button>
        <button
          style={polarityBtnStyle(polarity === '-')}
          onClick={() => onSetPolarity('-')}
          title="Negative: decreases the target" aria-label="Set polarity negative"
        >−</button>
      </div>
      <button
        onClick={onDelete}
        style={{
          display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px',
          background: 'none', border: `1px solid ${d.danger}55`, borderRadius: t.radius.sm, cursor: 'pointer',
          fontSize: t.fontSize.sm, color: d.danger,
        }}
      >Delete link</button>
    </div>,
    document.body,
  );
}
