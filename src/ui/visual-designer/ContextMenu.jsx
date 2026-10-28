import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Right-click menu, portal-rendered and clamped to the viewport.
// items: [{ label, onClick, danger? } | 'divider']
//
// UX-29: this is the only path to Add ghost / Pin/Unpin / per-sub-model
// re-layout (VisualDesigner.jsx's node/pane/edge context menus), so it
// needs real ARIA menu semantics, not just a div of buttons — role="menu"/
// "menuitem", focus landing on the first item on open, ArrowUp/Down roving
// focus (Home/End jump to the ends), and focus returning to whatever
// triggered the menu once it closes (Escape, an outside click, or picking
// an item all funnel through the same unmount, so one cleanup covers all
// three).
export default function ContextMenu({ x, y, items, onClose }) {
  const { C: d } = useTheme();
  const ref = useRef(null);
  const [pos, setPos] = useState({ x, y, visible: false });
  const itemRefs = useRef([]);
  itemRefs.current = [];
  function registerItemRef(el) { if (el) itemRefs.current.push(el); }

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

  // Focus the first item once the menu has actually positioned itself
  // (same "visible" flip as the clamp effect above — focusing before that
  // would steal focus while the menu is still at its unclamped, possibly
  // off-screen, first-paint position). Restore focus to whatever had it
  // before the menu opened (the right-clicked node, the canvas, …) on
  // close — covers Escape, an outside click, AND picking an item, since
  // all three unmount this component the same way.
  useEffect(() => {
    if (!pos.visible) return;
    const previouslyFocused = document.activeElement;
    itemRefs.current[0]?.focus();
    return () => { previouslyFocused?.focus?.(); };
  }, [pos.visible]);

  function focusItemAt(index) {
    const n = itemRefs.current.length;
    if (n === 0) return;
    const wrapped = ((index % n) + n) % n;
    itemRefs.current[wrapped]?.focus();
  }

  function onMenuKeyDown(e) {
    const current = itemRefs.current.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusItemAt(current + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusItemAt(current - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusItemAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusItemAt(itemRefs.current.length - 1); }
  }

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-orientation="vertical"
      onContextMenu={e => e.preventDefault()}
      onKeyDown={onMenuKeyDown}
      style={{
        position: 'fixed', top: pos.y, left: pos.x, minWidth: '170px',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        boxShadow: t.shadow.lg, zIndex: 1000, padding: '4px 0',
        opacity: pos.visible ? 1 : 0, fontFamily: t.fontFamily,
      }}
    >
      {items.map((item, i) => item === 'divider'
        ? <div key={`d${i}`} role="separator" style={{ height: '1px', background: d.border, margin: '4px 0' }} />
        : (
          <button
            key={item.label}
            ref={registerItemRef}
            title={item.title}
            role="menuitem"
            tabIndex={-1}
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
