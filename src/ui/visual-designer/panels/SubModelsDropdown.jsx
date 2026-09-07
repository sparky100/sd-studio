import { createPortal } from 'react-dom';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { usePopover } from '../../shared/usePopover.js';
import { IconTag } from '../../shared/Icon.jsx';

// Canvas toolbar control for sub-model visibility — one checkbox row per
// sub-model (independent show/hide; each can be toggled off on its own,
// any combination at once) plus a "Flatten sub-models" checkbox and a
// "Manage sub-models…" link into Define's own sub-model list editor
// (FormsEditor's `sectors` tab). Replaces the old floating SectorFilterPanel
// card, whose own filter was single-select (spotlight ONE sub-model, dim
// the rest) — genuinely different semantics, not just a relocation, per
// the Design-panel-consolidation sprint's Step 2.
//
// Built on the same trigger-anchored popover primitive (usePopover) as
// HeaderAccountMenu.jsx — outside-click/Escape-to-close and
// viewport-clamped positioning come from there, not reimplemented here.
export default function SubModelsDropdown({ sectors, hiddenSubModelIds, onToggleHidden, flattenSubModels, onToggleFlattenSubModels, onManageSubModels }) {
  const { C: d } = useTheme();
  const { open, setOpen, triggerRef, popoverRef, pos } = usePopover();

  if (sectors.length === 0) return null;

  const hiddenCount = sectors.filter(sm => hiddenSubModelIds.has(sm.id)).length;

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => setOpen(o => !o)}
        title="Sub-models" aria-label="Sub-models" aria-haspopup="menu" aria-expanded={open}
        style={{
          display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', minHeight: '36px',
          background: open ? d.surfaceHover : d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.textMuted, cursor: 'pointer', boxShadow: t.shadow.sm, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold,
        }}
      >
        <IconTag size={14} />
        <span>Sub-models</span>
        {hiddenCount > 0 && (
          <span style={{ padding: '1px 6px', borderRadius: t.radius.full, background: d.textMuted + '33', color: d.text, fontWeight: t.fontWeight.bold }}>{hiddenCount} hidden</span>
        )}
      </button>

      {open && createPortal(
        <div
          ref={popoverRef} role="menu" aria-label="Sub-models"
          style={{
            position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`,
            minWidth: '220px', maxWidth: 'min(280px, 90vw)', boxSizing: 'border-box',
            background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            boxShadow: t.shadow.lg, zIndex: t.zIndex.modal, opacity: pos.visible ? 1 : 0,
            padding: t.space.sm,
          }}
          // Same rationale as HeaderAccountMenu's popover: a click inside
          // must not bubble to a document-level "click outside" listener
          // elsewhere on the page (e.g. onPaneClick) and be mistaken for
          // one, closing something else or deselecting.
          onClick={e => e.stopPropagation()}
        >
          {sectors.map(sm => (
            <label key={sm.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 6px', borderRadius: t.radius.sm, cursor: 'pointer' }}>
              <input type="checkbox" checked={!hiddenSubModelIds.has(sm.id)} onChange={() => onToggleHidden(sm.id)} />
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: sm.color, flexShrink: 0 }} />
              <span style={{ fontSize: t.fontSize.sm, color: d.text, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sm.name}</span>
            </label>
          ))}

          <div style={{ borderTop: `1px solid ${d.border}`, margin: `${t.space.xs} 0` }} />

          <label
            title="Expand every sub-model and hide its colored container — members render flat on the canvas. Turning this off restores the colored boxes and each sub-model's own fold state."
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 6px', cursor: 'pointer' }}
          >
            <input type="checkbox" checked={flattenSubModels} onChange={e => onToggleFlattenSubModels(e.target.checked)} />
            <span style={{ fontSize: t.fontSize.sm, color: d.text }}>Flatten sub-models</span>
          </label>

          {onManageSubModels && (
            <>
              <div style={{ borderTop: `1px solid ${d.border}`, margin: `${t.space.xs} 0` }} />
              <button
                onClick={() => { onManageSubModels(); setOpen(false); }}
                style={{ width: '100%', textAlign: 'left', padding: '4px 6px', background: 'none', border: 'none', color: d.accent, fontSize: t.fontSize.sm, cursor: 'pointer' }}
              >Manage sub-models…</button>
            </>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
