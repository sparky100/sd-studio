import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import EvidenceCoveragePanel, { hasCoverageItems, unbackedCount } from './EvidenceCoveragePanel.jsx';
import LeveragePointsPanel, { hasLeverageData } from './LeveragePointsPanel.jsx';

// Single "Analysis" pill that folds the evidence/assumption coverage audit
// (EvidenceCoveragePanel) and the leverage-point audit (LeveragePointsPanel)
// behind one toggle, instead of two separate pills stacking up in the
// top-right overlay stack. Both stay individually collapsible-by-tap inside
// via their own filters/tiers; this just owns the shared open state and the
// shared pill. Each embedded block carries its own header (EvidenceCoverage
// gets one from here since it has only filters otherwise; LeveragePointsPanel
// renders its own) so stacked audits are distinguishable at a glance. Renders
// nothing at all when neither audit has anything to show.
export default function AnalysisPanel({ model, onSelect }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);

  const hasCoverage = hasCoverageItems(model);
  const hasLeverage = hasLeverageData(model);
  if (!hasCoverage && !hasLeverage) return null;

  const unbacked = hasCoverage ? unbackedCount(model) : 0;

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
        {unbacked > 0 && (
          <span style={{ padding: '1px 6px', borderRadius: t.radius.full, background: d.danger + '22', color: d.danger, fontWeight: t.fontWeight.bold }}>{unbacked} unbacked</span>
        )}
      </button>

      {open && (
        <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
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
