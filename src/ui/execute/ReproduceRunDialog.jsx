import { useEffect, useRef, useState } from 'react';
import { getRun } from '../../db/models.js';
import { useSimulation } from './useSimulation.js';
import {
  runConfigFromRecord,
  compareRunResults,
  summarizeComparison,
  engineVersionDiffers,
} from '../../engine/reproduce.js';
import { ENGINE_VERSION } from '../../engine/engineVersion.js';
import ConfirmDialog from '../shared/ConfirmDialog.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Reproduce Run — re-runs a stored run from its own immutable snapshot,
// config and seed, then checks the fresh numbers against the ones the run
// recorded.
//
// Why compare rather than just re-run: the engine is deterministic, so a
// faithful reproduction produces the same numbers. A difference therefore
// means something changed — most often the engine itself — and a user
// asking "can I trust this result?" deserves to be told, not left to
// assume.
//
// The dialog is mounted only when the user asks for it (HistoryPanel
// renders it conditionally), so the worker is never created on the normal
// render path of the run list.

function nameMapFor(snapshot) {
  const map = {};
  for (const kind of ['stocks', 'flows', 'auxiliaries', 'constants']) {
    for (const v of (snapshot && snapshot[kind]) || []) {
      if (v && v.id) map[v.id] = v.name || v.id;
    }
  }
  return map;
}

function formatNumber(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs !== 0 && (abs < 1e-4 || abs >= 1e7)) return n.toExponential(4);
  return Number(n.toPrecision(12)).toString();
}

export default function ReproduceRunDialog({ runId, runLabel, onClose }) {
  const { C: d } = useTheme();
  const sim = useSimulation();
  const [phase, setPhase] = useState('loading'); // loading | running | done | error
  const [comparison, setComparison] = useState(null);
  const [error, setError] = useState(null);
  const [names, setNames] = useState({});
  const [provenance, setProvenance] = useState(null);

  // The record is read in one place and kept in a ref as well as state:
  // the completion effect fires on a status change, and a ref guarantees
  // it sees the record the run was actually started from even if a render
  // is coalesced.
  const recordRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setComparison(null);
    setError(null);
    setProvenance(null);

    getRun(runId).then(({ data, error: err }) => {
      if (cancelled) return;
      if (err || !data) {
        setError(err?.message || 'This run could not be loaded.');
        setPhase('error');
        return;
      }
      recordRef.current = data;
      setNames(nameMapFor(data.model_snapshot));
      setProvenance({
        storedEngine: data.engine_version || 'unknown',
        currentEngine: ENGINE_VERSION,
        seed: data.base_seed,
        method: data.experiment_config?.integrationMethod || 'rk4',
        dt: data.experiment_config?.dt,
        stopTime: data.experiment_config?.stopTime,
      });

      if (!data.model_snapshot) {
        setError('This run has no stored model snapshot, so it cannot be re-run.');
        setPhase('error');
        return;
      }
      setPhase('running');
      sim.run(data.model_snapshot, runConfigFromRecord(data));
    });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  useEffect(() => {
    if (sim.status === 'complete' && sim.result) {
      const record = recordRef.current;
      setComparison(compareRunResults(record?.results, sim.result));
      setPhase('done');
    } else if (sim.status === 'error') {
      setError(sim.error || 'The re-run failed.');
      setPhase('error');
    }
  }, [sim.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const verdict = comparison ? summarizeComparison(comparison) : '';
  const diverged = comparison?.status === 'diverged';
  const identical = comparison?.status === 'identical';

  return (
    <ConfirmDialog
      title={runLabel ? `Reproduce: ${runLabel}` : 'Reproduce run'}
      confirmLabel="Close"
      cancelLabel={null}
      onClose={onClose}
      width="min(640px, 100%)"
    >
      {phase === 'loading' && (
        <p style={{ margin: 0, color: d.textMuted }}>Loading the run…</p>
      )}

      {phase === 'running' && (
        <p style={{ margin: 0, color: d.textMuted }}>
          Re-running the model from its stored snapshot, settings and seed…
        </p>
      )}

      {phase === 'error' && (
        <div
          role="alert"
          style={{ border: `1px solid ${d.danger}`, background: t.alpha(d.danger, 0.1), borderRadius: t.radius.md, padding: t.space.md, color: d.text }}
        >
          <p style={{ margin: 0, fontWeight: t.fontWeight.semibold, color: d.danger }}>The re-run did not complete</p>
          <p style={{ margin: `${t.space.xs} 0 0`, whiteSpace: 'pre-wrap' }}>{error}</p>
        </div>
      )}

      {phase === 'done' && comparison && (
        <>
          <div
            style={{
              border: `1px solid ${diverged ? d.danger : d.accent}`,
              background: diverged ? t.alpha(d.danger, 0.1) : t.alpha(d.accent, 0.1),
              borderRadius: t.radius.md,
              padding: t.space.md,
              color: d.text,
            }}
          >
            <p style={{ margin: 0, fontWeight: t.fontWeight.semibold }}>
              {identical ? 'Reproduced exactly' : diverged ? 'Reproduced with differences' : 'Could not be compared'}
            </p>
            <p style={{ margin: `${t.space.xs} 0 0` }}>{verdict}</p>
          </div>

          {provenance && (
            <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
              <div>
                {`Recorded with engine ${provenance.storedEngine} · re-run with engine ${provenance.currentEngine} · seed ${provenance.seed} · ${String(provenance.method).toUpperCase()} · DT ${provenance.dt} · to t=${provenance.stopTime}`}
              </div>
              {engineVersionDiffers(recordRef.current) && (
                <div style={{ marginTop: t.space.xs, color: d.text }}>
                  The engine has changed since this run was recorded, so the numbers are no longer guaranteed to match. Any difference below is expected.
                </div>
              )}
            </div>
          )}

          {comparison.timeAxisMismatch && (
            <p style={{ margin: 0, fontSize: t.fontSize.xs, color: d.textMuted }}>
              The two runs recorded a different number of time points, so only the points they share were compared.
            </p>
          )}

          {diverged && comparison.differences.length > 0 && (
            <div>
              <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.text, marginBottom: t.space.xs }}>
                {`Largest differences${comparison.totalDifferingPoints > comparison.differences.length ? ` (showing ${comparison.differences.length} of ${comparison.totalDifferingPoints} differing points)` : ''}`}
              </div>
              <div style={{ overflowX: 'auto', border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: t.fontSize.xs }}>
                  <thead>
                    <tr>
                      {['Variable', 'Element', 'Time', 'Original', 'Re-run', 'Difference'].map(h => (
                        <th key={h} style={{ textAlign: 'left', padding: '6px 8px', borderBottom: `1px solid ${d.border}`, color: d.textMuted, fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.differences.map((diff, i) => (
                      <tr key={`${diff.varId}-${diff.element}-${diff.time}-${i}`}>
                        <td style={{ padding: '6px 8px', borderBottom: `1px solid ${d.border}22`, color: d.text, whiteSpace: 'nowrap' }}>{names[diff.varId] || diff.varId}</td>
                        <td style={{ padding: '6px 8px', borderBottom: `1px solid ${d.border}22`, color: d.textMuted }}>{diff.element ?? '—'}</td>
                        <td style={{ padding: '6px 8px', borderBottom: `1px solid ${d.border}22`, color: d.textMuted, whiteSpace: 'nowrap' }}>{diff.time ?? '—'}</td>
                        <td style={{ padding: '6px 8px', borderBottom: `1px solid ${d.border}22`, color: d.text, whiteSpace: 'nowrap' }}>{formatNumber(diff.stored)}</td>
                        <td style={{ padding: '6px 8px', borderBottom: `1px solid ${d.border}22`, color: d.text, whiteSpace: 'nowrap' }}>{formatNumber(diff.fresh)}</td>
                        <td style={{ padding: '6px 8px', borderBottom: `1px solid ${d.border}22`, color: d.danger, whiteSpace: 'nowrap' }}>{`${(diff.relDiff * 100).toPrecision(4)}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {identical && (
            <p style={{ margin: 0, fontSize: t.fontSize.xs, color: d.textMuted }}>
              Every recorded series matches the original run to the last bit. This run is reproducible from the snapshot, settings and seed it was recorded with.
            </p>
          )}
        </>
      )}
    </ConfirmDialog>
  );
}
