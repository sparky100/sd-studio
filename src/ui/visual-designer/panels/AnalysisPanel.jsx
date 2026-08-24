import { useState, useMemo } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { validateModel } from '../../../engine/validator.js';
import EvidenceCoveragePanel, { hasCoverageItems, unbackedCount } from './EvidenceCoveragePanel.jsx';
import LeveragePointsPanel, { hasLeverageData } from './LeveragePointsPanel.jsx';
import ModelHealthPanel from './ModelHealthPanel.jsx';

// Single "Analysis" pill that folds the model-health scorecard (3J/FN-18 —
// ModelHealthPanel, aggregating validateModel's errors/warnings by
// category), the evidence/assumption coverage audit (EvidenceCoveragePanel)
// and the leverage-point audit (LeveragePointsPanel) behind one toggle,
// instead of separate pills stacking up in the top-right overlay stack. All
// stay individually collapsible inside; this just owns the shared open
// state and the shared pill. Each embedded block carries its own header so
// stacked audits are distinguishable at a glance. Renders nothing at all on
// an empty canvas (no variables → nothing to check, no audits to show).
export default function AnalysisPanel({ model, onSelect }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);

  // Memoised per model identity — the same guard ModelDetail uses (CR-32),
  // so canvas drags/re-renders don't re-validate an unchanged model.
  const validation = useMemo(() => validateModel(model), [model]);

  const hasCoverage = hasCoverageItems(model);
  const hasLeverage = hasLeverageData(model);
  const hasVariables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].length > 0;
  if (!hasCoverage && !hasLeverage && !hasVariables) return null;

  const unbacked = hasCoverage ? unbackedCount(model) : 0;
  const errorCount = validation.errors.length;

  const auditHeader = label => (
    <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.text, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{label}</div>
  );

  return (
    <div style={{ flexShrink: 0, maxWidth: open ? 'min(300px, 82vw)' : undefined }}>
      <button
        onClick={() => setOpen(o => !o)}
        title="Model analysis"
        aria-expanded={open}
        style={{
          display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 10px', cursor: 'pointer',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.md,
          fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
        }}
      >
        <span style={{ letterSpacing: '0.06em', textTransform: 'uppercase' }}>Analysis</span>
        {errorCount > 0 && (
          <span style={{ padding: '1px 6px', borderRadius: t.radius.full, background: d.danger + '22', color: d.danger, fontWeight: t.fontWeight.bold }}>{errorCount} error{errorCount === 1 ? '' : 's'}</span>
        )}
        {unbacked > 0 && (
          <span style={{ padding: '1px 6px', borderRadius: t.radius.full, background: d.danger + '22', color: d.danger, fontWeight: t.fontWeight.bold }}>{unbacked} unbacked</span>
        )}
      </button>

      {open && (
        <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
          {hasVariables && (
            <div>
              {auditHeader('Model health')}
              <ModelHealthPanel validation={validation} />
            </div>
          )}
          {hasCoverage && (
            <div>
              {auditHeader('Evidence & assumptions')}
              <EvidenceCoveragePanel model={model} onSelect={onSelect} embedded />
            </div>
          )}
          {hasLeverage && <LeveragePointsPanel model={model} embedded />}
        </div>
      )}
    </div>
  );
}
