import { useState, useRef, useEffect } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { formatDt } from '../shared/charts/formatValue.js';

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
  const workerRef = useRef(null);
  useEffect(() => () => { workerRef.current?.terminate(); workerRef.current = null; }, []);
  const [progress, setProgress] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const ed = model.experimentDefaults || {};
  const dt = Number(ed.dt ?? 0.25);
  function cancelAssessment() {
    workerRef.current?.terminate();
    workerRef.current = null;
    setBusy(false);
    setProgress(null);
    setReport(null);
    setError(null);
    setCancelled(true);
  }
  const [cancelled, setCancelled] = useState(false);
  function assess() {
    workerRef.current?.terminate();
    setBusy(true);
    setCancelled(false);
    setReport(null);
    setError(null);
    setProgress(null);
    const worker = new Worker(new URL('../../engine/convergenceWorker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const finish = () => {
      if (workerRef.current !== worker) return;
      worker.terminate();
      workerRef.current = null;
      setBusy(false);
    };
    worker.onmessage = ({ data }) => {
      if (workerRef.current !== worker) return;
      if (data.type === 'START') setProgress({ ...data.progress, active: true });
      if (data.type === 'PROGRESS') setProgress({ ...data.progress, active: false });
      if (data.type === 'RESULT') { setReport(data.report); finish(); }
      if (data.type === 'ERROR') { setError(data.message); finish(); }
    };
    worker.onerror = e => { if (workerRef.current === worker) { setError(e.message || 'Assessment worker failed'); finish(); } };
    worker.postMessage({ type: 'ASSESS', model });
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
      {busy && <button type="button" onClick={cancelAssessment} style={{ marginLeft: 8, padding: '5px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text }}>Cancel assessment</button>}
      {cancelled && !busy && <p role="status" style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Assessment cancelled.</p>}
      {busy && <span role="status" title={progress?.active ? `DT ${progress.dt}` : undefined} style={{ marginLeft: 8, fontSize: t.fontSize.xs, color: d.textMuted }}>
        {progress ? (progress.active ? `Running ${progress.current} of ${progress.maximum} (DT ${formatDt(progress.dt)}); ${progress.completed} completed` : `${progress.completed} of ${progress.maximum} runs completed`) : 'Starting…'}
      </span>}
      {error && <p role="alert" style={{ color: d.warning, fontSize: t.fontSize.xs }}>{error}</p>}
      {report && <div role="status" style={{ marginTop: 8, fontSize: t.fontSize.xs, color: d.text }}>
        {recommended !== null ? (
          <>
            <p>Results stabilised under refinement. Suggested DT: <strong title={String(recommended)}>{formatDt(recommended)}</strong>.</p>
            <button type="button" disabled={disabled || busy || dt === recommended} onClick={() => onApply(recommended)}
              style={{ marginTop: 6, padding: '5px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text }}>
              {dt === recommended ? 'Already applied' : 'Apply suggested DT'}
            </button>
          </>
        ) : <p>No DT recommendation available. {reason || 'Results did not stabilise.'}</p>}
        <p style={{ color: d.textMuted, marginTop: 6 }} title={(report.testedDts || []).join(', ') || undefined}>
          Tested DTs: {(report.testedDts || []).map(formatDt).join(', ') || 'none'}
        </p>
      </div>}
    </div>
  );
}
