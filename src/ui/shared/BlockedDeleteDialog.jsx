import { useEffect, useRef } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { labelFor } from '../../shared/nodeLabels.js';

function describeReference(ref) {
  switch (ref.via) {
    case 'equation':            return `${labelFor(ref.kind)} "${ref.name}" — equation`;
    case 'tableFunctionInput':  return `${labelFor('tableFunction')} "${ref.name}" — table function input`;
    case 'causalLink':          return `Causal link to/from "${ref.name}"`;
    case 'referenceMode':       return `Reference mode "${ref.name}"`;
    case 'goal':                return `Goal "${ref.name}"`;
    default:                    return ref.name;
  }
}

// Shown when the user tries to delete a variable still referenced
// elsewhere in the model — deletion is refused entirely rather than
// silently orphaning whatever referenced it. See
// engine/variableUsage.js's findVariableReferences for what counts as a
// reference and why: equations reference other variables by name, so a
// stale reference doesn't surface as an error until validation or a run,
// far removed from the moment that actually broke it.
//
// `items`: [{ id, kind, name, refs }]. `onGoTo(id)`, if provided, is called
// when a reference row is clickable (only equation/table-function-input
// references resolve to a real canvas node — a causal link/reference mode/
// goal's own id isn't one, so those rows render as plain text).
export default function BlockedDeleteDialog({ items, onGoTo, onClose }) {
  const { C: d } = useTheme();
  const dialogRef = useRef(null);

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [onClose]);

  if (!items || items.length === 0) return null;

  return (
    <div
      role="presentation"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' }}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="blocked-delete-heading"
        style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(480px, 100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}`, flexShrink: 0 }}>
          <div id="blocked-delete-heading" style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.danger }}>
            Can't delete — still in use
          </div>
          <button
            aria-label="Close" onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm }}
          >✕</button>
        </div>

        <div style={{ padding: t.space.lg, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: t.space.md }}>
          {items.map(item => (
            <div key={item.id}>
              <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs }}>
                {`${labelFor(item.kind)} "${item.name}" is used by:`}
              </div>
              <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {item.refs.map((ref, i) => {
                  const clickable = !!onGoTo && (ref.via === 'equation' || ref.via === 'tableFunctionInput');
                  return (
                    <li key={i} style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
                      {clickable ? (
                        <button
                          onClick={() => { onGoTo(ref.id); onClose(); }}
                          style={{ background: 'none', border: 'none', padding: 0, color: d.accent, textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}
                        >{describeReference(ref)}</button>
                      ) : describeReference(ref)}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.5 }}>
            {`Remove or update these references first, then delete ${items.length === 1 ? 'it' : 'them'}.`}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: `${t.space.md} ${t.space.lg}`, borderTop: `1px solid ${d.border}`, flexShrink: 0 }}>
          <button
            onClick={onClose}
            style={{ padding: '8px 16px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm }}
          >OK</button>
        </div>
      </div>
    </div>
  );
}
