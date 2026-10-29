import { useState, useRef, useEffect } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { downloadText } from '../shared/downloadText.js';
import { safeFileStem } from '../../reports/reportDownload.js';
import { buildDtAssessmentReport, dtAssessmentReasons as reasonText, dtOutputName, formatDifferencePercent, worstPercentage } from '../../reports/dtAssessmentReport.js';
import { formatDt } from '../shared/charts/formatValue.js';

export default function DtAssessment({ model, onApply, disabled = false }) {
  const { C: d } = useTheme();
  const [busy, setBusy] = useState(false);
  const workerRef = useRef(null);
  useEffect(() => () => { workerRef.current?.terminate(); workerRef.current = null; }, []);
  const [progress, setProgress] = useState(null);
  const [latestComparison, setLatestComparison] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const ed = model.experimentDefaults || {};
  const dt = Number(ed.dt ?? 0.25);
  function cancelAssessment() {
    workerRef.current?.terminate();
    workerRef.current = null;
    setBusy(false);
    setProgress(null);
    setLatestComparison(null);
    setReport(null);
    setError(null);
    setCancelled(true);
  }
  const [cancelled, setCancelled] = useState(false);
  // A report and its recommendation belong to the model that was assessed.
  // Editing settings or equations must not leave an old report downloadable.
  useEffect(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setBusy(false);
    setProgress(null);
    setLatestComparison(null);
    setReport(null);
    setError(null);
    setCancelled(false);
  }, [model]);
  function assess() {
    workerRef.current?.terminate();
    setBusy(true);
    setCancelled(false);
    setReport(null);
    setError(null);
    setProgress(null);
    setLatestComparison(null);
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
      if (data.type === 'PROGRESS') {
        setProgress({ ...data.progress, active: false });
        if (data.progress.comparison) setLatestComparison(data.progress.comparison);
      }
      if (data.type === 'RESULT') { setReport(data.report); finish(); }
      if (data.type === 'ERROR') { setError(data.message); finish(); }
    };
    worker.onerror = e => { if (workerRef.current === worker) { setError(e.message || 'Assessment worker failed'); finish(); } };
    worker.postMessage({ type: 'ASSESS', model });
  }
  const recommended = report?.status === 'converged' && Number.isFinite(report.recommendedDt)
    ? report.recommendedDt : null;
  const reason = report?.error || reasonText[report?.reason] || report?.reason;
  const latest = busy ? latestComparison : report?.comparisons?.at(-1);
  const worst = worstPercentage(latest);
  return (
    <div style={{ gridColumn: '1 / -1', minWidth: 0, padding: t.space.sm, border: `1px solid ${d.border}`, borderRadius: t.radius.sm }}>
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
      {(busy || report) && <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, margin: '6px 0' }}>
        {worst ? <>Latest comparison ({formatDt(latest.coarseDt)} → {formatDt(latest.fineDt)}): worst difference <strong>{formatDifferencePercent(worst.percent)}</strong> — {dtOutputName(model, worst.variable)}.</>
          : latest && !latest.compared ? <>Latest DT pair not compared. {reasonText[latest.reason] || latest.reason}</>
            : busy ? 'Waiting for two completed runs to compare.' : null}
      </p>}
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
        {report.comparisons?.length > 0 && <>
          <p style={{ color: d.textMuted }}>Percentages compare saved results as a share of each output’s largest absolute value across both runs.</p>
          <div style={{ overflowX: 'auto' }}>
            <table aria-label="DT comparisons" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead><tr><th scope="col">DT change</th><th scope="col">Worst difference</th><th scope="col">Output</th></tr></thead>
              <tbody>{report.comparisons.map((comparison, i) => {
                const value = worstPercentage(comparison);
                return <tr key={i}>
                  <td style={{ padding: '4px 8px 4px 0' }}>{formatDt(comparison.coarseDt)} → {formatDt(comparison.fineDt)}</td>
                  <td style={{ padding: '4px 8px 4px 0' }}>{value ? formatDifferencePercent(value.percent) : 'Not compared'}</td>
                  <td style={{ overflowWrap: 'anywhere' }}>{value ? dtOutputName(model, value.variable) : reasonText[comparison.reason] || comparison.reason}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <button type="button" onClick={() => downloadText(buildDtAssessmentReport(model, report), `${safeFileStem(model.name)}-dt-assessment.md`, 'text/markdown')}
            style={{ marginTop: 8, padding: '5px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text }}>
            Download DT report
          </button>
        </>}
      </div>}
    </div>
  );
}
