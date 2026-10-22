import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { labelFor } from '../../shared/nodeLabels.js';
import ConfirmDialog from './ConfirmDialog.jsx';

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
  ['tests', 'model test'],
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
// assembles `items`/`summary` from it). Renders on ConfirmDialog.jsx's
// shared shell (UX-26) — this component now owns only the specialized
// cascade-preview content, not the overlay/dialog/Escape/focus/
// double-click-guard mechanics, which live once in that shared component.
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
//   - `items` empty (only structural cascade, or nothing at all beyond the
//     variable itself): a lighter confirm, labeled "Delete".
export default function ConfirmDeleteDialog({ items, summary, onConfirm, onGoTo, onClose }) {
  const { C: d } = useTheme();
  const hasBreaking = (items || []).length > 0;
  const cascadeParts = summarizeCascade(summary);

  return (
    <ConfirmDialog
      title={hasBreaking ? 'Delete anyway?' : 'Delete?'}
      confirmLabel={hasBreaking ? 'Delete anyway' : 'Delete'}
      danger
      onConfirm={onConfirm}
      onClose={onClose}
    >
      {hasBreaking && items.map(item => (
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
      ))}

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
    </ConfirmDialog>
  );
}
