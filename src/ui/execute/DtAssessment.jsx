import { useState } from 'react';
import { studyModelConvergence } from '../../engine/studyModelConvergence.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

const reasonText = {
  'axes-differ': 'Output timestamps do not align across DT values. Set a save interval that is a whole multiple of each tested DT.',
  'step-budget': 'The assessment reached its execution limit.',
  'run-budget': 'Results did not stabilise within the tested DT values.',
  'run-failed': 'A simulation could not complete.',
  'need-three-resolutions': 'At least three DT values are needed.',
  'non-finite': 'One or more results were not finite.',
  'nothing-comparable': 'No comparable output variables were found.',
};

export default function DtAssessment({ model, onApply, disabled = false }) {
  const { C: d } = useTheme();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const ed = model.experimentDefaults || {};
  const dt = Number(ed.dt ?? 0.25);
  async function assess() {
    setBusy(true);
    setReport(null);
    setError(null);
    setProgress(null);
    // Give React a chance to show the running state before synchronous engine work.
    await new Promise(resolve => setTimeout(resolve, 0));
    try {
      const result = await studyModelConvergence(model, {
        maxRuns: 5,
        maxTotalSteps: 200000,
        onProgress: setProgress,
      });
      setReport(result);
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  }
  const recommended = report?.status === 'converged' && Number.isFinite(report.recommendedDt)
    ? report.recommendedDt : null;
  const reason = report?.error || reasonText[report?.reason] || report?.reason;
  return (
    <div style={{ marginTop: t.space.md, padding: t.space.sm, border: `1px solid ${d.border}`, borderRadius: t.radius.sm }}>
      <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text }}>DT assessment</div>
      <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, margin: '4px 0 8px' }}>
        Compare results at progressively smaller time steps. This is guidance on numerical stability, not proof of absolute accuracy.
      </p>
      <button type="button" disabled={disabled || busy || !(dt > 0)} onClick={assess}
        style={{ padding: '5px 10px', borderRadius: t.radius.sm, border: `1px solid ${d.border}`, background: d.inputBg, color: d.text, cursor: busy ? 'wait' : 'pointer' }}>
        {busy ? 'Assessing…' : 'Assess DT'}
      </button>
      {busy && <span role="status" style={{ marginLeft: 8, fontSize: t.fontSize.xs, color: d.textMuted }}>
        {progress ? `${progress.completed} of ${progress.maximum} runs completed` : 'Starting…'}
      </span>}
      {error && <p role="alert" style={{ color: d.warning, fontSize: t.fontSize.xs }}>{error}</p>}
      {report && <div role="status" style={{ marginTop: 8, fontSize: t.fontSize.xs, color: d.text }}>
        {recommended !== null ? (
          <>
            <p>Results stabilised under refinement. Suggested DT: <strong>{recommended}</strong>.</p>
            <button type="button" disabled={disabled || busy || dt === recommended} onClick={() => onApply(recommended)}
              style={{ marginTop: 6, padding: '5px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text }}>
              {dt === recommended ? 'Already applied' : 'Apply suggested DT'}
            </button>
          </>
        ) : <p>No DT recommendation available. {reason || 'Results did not stabilise.'}</p>}
        <p style={{ color: d.textMuted, marginTop: 6 }}>
          Tested DTs: {(report.runs || []).map(r => r.dt).join(', ') || 'none'}
        </p>
      </div>}
    </div>
  );
}
