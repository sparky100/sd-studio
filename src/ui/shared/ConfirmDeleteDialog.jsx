import { useEffect, useRef } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { labelFor } from '../../shared/nodeLabels.js';

function describeReference(ref) {
  // `breaking` refs (the only kind the dialog lists) are always equations —
  // see planVariableDelete/classifyVariableReferences in variableUsage.js.
  return `${labelFor(ref.kind)} "${ref.name}" — equation`;
}

// Counts from engine/variableUsage.js's cascadeSummary — what resolveNodesDelete
// will remove beyond the variables themselves. Ordered for display; each entry
// is `[key, singular label]`.
const CASCADE_LABELS = [
  ['causalLinks', 'causal link'],
  ['referenceModes', 'reference mode'],
  ['goals', 'goal'],
  ['tableFunctions', 'table-function input'],
  ['flows', 'flow connection'],
  ['backingLinks', 'evidence/assumption link'],
  ['ghosts', 'ghost node'],
];

function summarizeCascade(summary) {
  const parts = [];
  for (const [key, singular] of CASCADE_LABELS) {
    const n = summary?.[key] || 0;
    if (n > 0) parts.push(`${n} ${singular}${n !== 1 ? 's' : ''}`);
  }
  return parts;
}

// Confirmation shown before a delete that affects more than the variable
// itself (see engine/variableUsage.js's planVariableDelete — the caller
// assembles `items`/`summary` from it).
//
// `items`: [{ id, kind, name, breaking }] — variables whose equations still
//   reference them. `breaking` is that list of equation refs (clickable via
//   `onGoTo`, which must resolve to a real canvas/table variable id).
// `summary`: cascadeSummary counts of what else gets removed.
// `onConfirm()`: run the delete (the caller applies resolveNodesDelete).
// `onClose()`: dismiss without deleting.
//
// Two renderings:
//   - `items` non-empty: the user is about to break equations — the dialog is
//     a warning, listing those equations, and the confirm button is labeled
//     "Delete anyway".
//   - `items` empty (only structural cascade): a lighter confirm that still
//     lists what will also be removed, labeled "Delete".
export default function ConfirmDeleteDialog({ items, summary, onConfirm, onGoTo, onClose }) {
  const { C: d } = useTheme();
  const dialogRef = useRef(null);
  const hasBreaking = (items || []).length > 0;
  const cascadeParts = summarizeCascade(summary);
  // Guards against a double-click/double-tap firing onConfirm twice — with
  // nothing to disable the button synchronously, two fast clicks landing
  // before the parent re-renders (and this dialog unmounts) would otherwise
  // push two deletions onto the undo stack, silently requiring two Undos to
  // fully recover from one accidental extra click.
  const confirmedRef = useRef(false);
  function handleConfirm() {
    if (confirmedRef.current) return;
    confirmedRef.current = true;
    onConfirm();
    onClose();
  }

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [onClose]);

  return (
    <div
      role="presentation"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' }}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="confirm-delete-heading"
        style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(480px, 100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}`, flexShrink: 0 }}>
          <div id="confirm-delete-heading" style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.text }}>
            {hasBreaking ? 'Delete anyway?' : 'Delete?'}
          </div>
          <button
            aria-label="Close" onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm }}
          >✕</button>
        </div>

        <div style={{ padding: t.space.lg, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: t.space.md }}>
          {hasBreaking ? (
            items.map(item => (
              <div key={item.id}>
                <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs }}>
                  {`${labelFor(item.kind)} "${item.name}" is used by:`}
                </div>
                <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {item.breaking.map((ref, i) => (
                    <li key={i} style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
                      {onGoTo ? (
                        <button
                          onClick={() => { onGoTo(ref.id); onClose(); }}
                          style={{ background: 'none', border: 'none', padding: 0, color: d.accent, textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}
                        >{describeReference(ref)}</button>
                      ) : describeReference(ref)}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          ) : null}

          {cascadeParts.length > 0 && (
            <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.5 }}>
              {`This will also remove: ${cascadeParts.join(', ')}.`}
            </div>
          )}

          {hasBreaking && (
            <div style={{ fontSize: t.fontSize.xs, color: d.warning, lineHeight: 1.5 }}>
              Deleting will leave the equations above referencing a variable that no longer exists. They will show a validation error until you update them — and anything that in turn depends on those equations will compute wrong results until then, even though it isn't listed here.
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: t.space.sm, padding: `${t.space.md} ${t.space.lg}`, borderTop: `1px solid ${d.border}`, flexShrink: 0 }}>
          <button
            onClick={onClose}
            style={{ padding: '8px 16px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.text, cursor: 'pointer', fontWeight: t.fontWeight.normal, fontSize: t.fontSize.sm }}
          >Cancel</button>
          <button
            onClick={handleConfirm}
            style={{ padding: '8px 16px', background: d.danger, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm }}
          >{hasBreaking ? 'Delete anyway' : 'Delete'}</button>
        </div>
      </div>
    </div>
  );
}
