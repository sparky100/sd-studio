import { useMemo } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { robustnessFor } from '../../reports/robustnessSummary.js';

// The Robust verdict shown with a run's charts. Its single-run checks (non-finite
// values, clamped stocks, ringing near DT) cost nothing, yet they used to appear
// only in Run → Assess, so a run could show integrator ringing with nothing to
// say so. Renders nothing when the run holds up. Pass `model` and `result`, or a
// `flagged` summary already worked out by robustnessFor. `label` names the case
// when several runs share one page; `onOpenAssess` adds the link into Assess.
export default function RunRobustNotice({ model, result, flagged: given, label, onOpenAssess }) {
  const { C: d } = useTheme();
  const computed = useMemo(() => (given === undefined ? robustnessFor(model, result) : null), [given, model, result]);
  const flagged = given === undefined ? computed : given;
  if (!flagged) return null;
  const tone = flagged.state === 'problem' ? d.danger : d.warning;
  const shown = flagged.messages.slice(0, 3);
  return (
    <div
      role="status"
      data-testid="run-robust-notice"
      style={{
        border: `1px solid ${tone}`, borderRadius: t.radius.sm, background: t.alpha(tone, 0.08),
        padding: `${t.space.sm} ${t.space.md}`, fontSize: t.fontSize.xs, color: d.text,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
        <strong style={{ color: tone }}>{`${label ? `${label} · ` : ''}Robustness: ${flagged.stateLabel}`}</strong>
        <span style={{ flex: 1, minWidth: 160 }}>{flagged.headline}</span>
        {onOpenAssess && (
          <button
            type="button"
            onClick={onOpenAssess}
            style={{
              padding: '4px 10px', minHeight: 28, cursor: 'pointer', fontSize: t.fontSize.xs,
              borderRadius: t.radius.sm, border: `1px solid ${d.border}`, background: 'none', color: d.accent,
            }}
          >Open Assess</button>
        )}
      </div>
      {shown.length > 0 && (
        <details style={{ marginTop: 4 }}>
          <summary style={{ cursor: 'pointer', color: d.textMuted }}>Details</summary>
          {shown.map((message, i) => (
            <div key={i} style={{ color: d.textMuted, paddingLeft: t.space.sm, marginTop: 2 }}>{message}</div>
          ))}
          {flagged.messages.length > shown.length && (
            <div style={{ color: d.textMuted, paddingLeft: t.space.sm }}>{`and ${flagged.messages.length - shown.length} more`}</div>
          )}
        </details>
      )}
    </div>
  );
}
