import { useState, useEffect } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { IconCircleX, IconAlertTriangle } from './Icon.jsx';

// Single-line replacement for ValidationPanel's own header+expandable-list
// treatment, used ONLY for ModelDetail.jsx's cross-tab "something's wrong
// with this model" banner (Step 5, design-panel-consolidation sprint).
// ValidationPanel itself is untouched — its other consumers (RunControls'
// compact pill, TableTab's "Go to" links via getItemLink/onGoTo) keep their
// existing behavior unchanged; this is a new, purpose-specific component
// rather than a new mode bolted onto that more general one.
//
// No expandable message list any more — every message this banner used to
// list inline already has a permanent home in the Model tab's Health
// section (Step 1), so re-listing them here was pure duplication. Clicking
// the banner (or pressing Enter/Space on it, same as ValidationPanel's own
// disclosure rows) calls onReviewHealth — the caller wires that to: switch
// to Draw/visual mode, expand the right panel, switch to Model scope, and
// open+scroll to Health (see VisualDesigner.jsx's own focusHealth prop).
//
// `dismissible`/dismiss-only-for-warnings-never-errors and the
// content-keyed auto-reset are unchanged from ValidationPanel's own rule
// (see that file's header comment for the full rationale) — an error means
// the model literally cannot run, so that gate stays hard and permanent.
export default function ModelHealthBanner({ errors = [], warnings = [], dismissible = false, onReviewHealth }) {
  const { C: d } = useTheme();
  const [dismissed, setDismissed] = useState(false);

  const hasErrors = errors.length > 0;
  const hasWarnings = warnings.length > 0;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setDismissed(false); }, [JSON.stringify(errors), JSON.stringify(warnings)]);

  if (!hasErrors && !hasWarnings) return null;
  const status = hasErrors ? 'error' : 'warning';
  if (dismissible && status === 'warning' && dismissed) return null;

  const bg = { error: t.alpha(d.danger, 0.14), warning: t.alpha(d.warning, 0.14) }[status];
  const border = { error: d.danger, warning: d.warning }[status];
  const Icon = { error: IconCircleX, warning: IconAlertTriangle }[status];
  const text = status === 'error'
    ? `${errors.length} error${errors.length === 1 ? '' : 's'} — model cannot run — review in Model panel`
    : `${warnings.length} warning${warnings.length === 1 ? '' : 's'} before this model can run — review in Model panel`;

  function onKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onReviewHealth?.(); }
  }

  return (
    <div
      onClick={onReviewHealth} onKeyDown={onKeyDown} role="button" tabIndex={0}
      style={{
        borderRadius: t.radius.md, border: `1px solid ${border}44`, background: bg, marginBottom: t.space.sm,
        padding: '8px 14px', fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: border,
        display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none',
      }}
    >
      <Icon size={14} />
      <span style={{ flex: 1 }}>{text}</span>
      {dismissible && status === 'warning' && (
        <button
          onClick={e => { e.stopPropagation(); setDismissed(true); }}
          aria-label="Dismiss warnings" title="Dismiss until the warnings change"
          style={{ background: 'none', border: 'none', padding: '2px 4px', margin: 0, cursor: 'pointer', color: border, fontSize: t.fontSize.sm, lineHeight: 1, flexShrink: 0 }}
        >✕</button>
      )}
    </div>
  );
}
