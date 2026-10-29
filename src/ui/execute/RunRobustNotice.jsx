import { useMemo } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { assessModel, stateWords } from '../../engine/assessModel.js';

// The Robust verdict from Assess, shown where the run's charts are. Its
// single-run checks (non-finite values, clamped stocks, ringing near DT) cost
// nothing, yet they only appeared if the user opened Assess, so a run could
// show integrator ringing as if it were behaviour. Renders nothing when the
// run holds up; the half-step comparison stays a button in Assess.
export default function RunRobustNotice({ model, result, onOpenAssess }) {
  const { C: d } = useTheme();
  const robust = useMemo(
    () => (result?.timeSeries ? assessModel(model, { result }).verdicts.robust : null),
    [model, result],
  );
  if (!robust || (robust.state !== 'attention' && robust.state !== 'problem')) return null;
  const tone = robust.state === 'problem' ? d.danger : d.warning;
  const shown = robust.findings.slice(0, 3);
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
        <strong style={{ color: tone }}>{`Robustness: ${stateWords(robust.state)}`}</strong>
        <span style={{ flex: 1, minWidth: 160 }}>{robust.headline}</span>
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
          {shown.map(f => (
            <div key={f.id} style={{ color: d.textMuted, paddingLeft: t.space.sm, marginTop: 2 }}>{f.message}</div>
          ))}
          {robust.findings.length > shown.length && (
            <div style={{ color: d.textMuted, paddingLeft: t.space.sm }}>{`and ${robust.findings.length - shown.length} more`}</div>
          )}
        </details>
      )}
    </div>
  );
}
