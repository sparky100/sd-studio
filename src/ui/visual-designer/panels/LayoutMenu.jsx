import { createPortal } from 'react-dom';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { usePopover } from '../../shared/usePopover.js';
import { IconChevronDown, IconMenu } from '../../shared/Icon.jsx';

// The canvas "Layout" menu — the actions that MOVE nodes (and so edit the
// model's saved positions; each is undoable). Sits next to the View menu on
// the canvas toolbar so the split is clear: View changes what you see,
// Layout changes where things are. It used to live at the bottom of the
// Variable Explorer panel, where it was easy to miss.
//
// `items` is [{ label, onClick, danger?, title? }] — the caller decides which
// actions apply to the diagram currently showing (Stocks & flows has its own
// layout, so only its own tidy applies there).
export default function LayoutMenu({ items, compact = false }) {
  const { C: d } = useTheme();
  const { open, setOpen, triggerRef, popoverRef, pos } = usePopover();
  if (!items || items.length === 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => setOpen(o => !o)}
        title="Layout — tidy or reset node positions" aria-label="Layout" aria-haspopup="menu" aria-expanded={open}
        style={{
          display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', minHeight: '36px', flexShrink: 0,
          background: open ? d.surfaceHover : d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.text, cursor: 'pointer', boxShadow: t.shadow.sm, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold,
          whiteSpace: 'nowrap',
          ...(compact ? { width: 44, minHeight: 44, padding: 0, justifyContent: 'center', gap: 0 } : null),
        }}
      >
        {compact ? <IconMenu size={18} /> : <><span>Layout</span><IconChevronDown size={12} /></>}
      </button>

      {open && createPortal(
        <div
          ref={popoverRef} role="menu" aria-label="Layout"
          style={{
            position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`,
            minWidth: '200px', maxWidth: 'min(280px, 90vw)', boxSizing: 'border-box',
            background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            boxShadow: t.shadow.lg, zIndex: t.zIndex.modal, opacity: pos.visible ? 1 : 0,
            padding: t.space.xs,
          }}
          onClick={e => e.stopPropagation()}
        >
          {items.map(item => (
            <button
              key={item.label} role="menuitem" title={item.title}
              onClick={() => { setOpen(false); item.onClick(); }}
              style={{
                display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', minHeight: compact ? '44px' : '36px',
                background: 'none', border: 'none', borderRadius: t.radius.sm, cursor: 'pointer',
                color: item.danger ? d.danger : d.text, fontSize: t.fontSize.sm,
              }}
            >{item.label}</button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
