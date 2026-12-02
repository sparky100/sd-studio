import { Fragment, useState, useMemo } from 'react';
import { useBatchSimulation } from './useBatchSimulation.js';
import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { buildExtremeConditionsRuns, analyzeExtremeConditionsResults } from '../../engine/extremeConditions.js';
import { evaluateGoalsAcrossRuns } from './GoalsPanel.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconCheck, IconCircleX, IconAlertTriangle } from '../shared/Icon.jsx';

// 4E (FN-15): one click runs Sterman's standard extreme-conditions ritual —
// every selected constant forced to 0 and to an extreme, twice the runs
// each — and reports a compact pass/fail matrix. Capped so an unbounded
// battery (N constants x 2 = 2N worker runs) can't be triggered
// accidentally on a large model; de-selectable so the user can narrow it to
// the parameters they actually want to stress.
const VARIABLE_CAP = 20;

function StatusIcon({ ok, warn, d }) {
  if (warn) return <span style={{ display: 'inline-flex', color: d.warning }}><IconAlertTriangle size={12} /></span>;
  return <span style={{ display: 'inline-flex', color: ok ? d.success : d.danger }}>{ok ? <IconCheck size={12} /> : <IconCircleX size={12} />}</span>;
}

function buildBatteryConfig(model) {
  const ed = model.experimentDefaults || {};
  return {
    stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
    integrationMethod: ed.integrationMethod || 'rk4',
    warmupPeriod: ed.warmupPeriod || 0, seed: ed.seed ?? 42,
    stochasticTerms: !!ed.stochasticTerms,
    outputVariables: ed.outputVariables || [],
  };
}

// Merges the two independent post-passes over the same runBatch output
// (analyzeExtremeConditionsResults for structural checks, evaluateGoalsAcrossRuns
// for assertion goals) into one row per case for the matrix. Exported for
// direct testing without mounting the component.
export function buildBatteryRows(cases, runResults, goals, model) {
  const structural = analyzeExtremeConditionsResults(cases, runResults);
  const goalsAnnotated = evaluateGoalsAcrossRuns(goals, runResults, model);
  return structural.map((s, i) => {
    const failedGoals = (goalsAnnotated[i]?.goalsEval || []).filter(g => g.evaluated && !g.pass);
    return { ...s, failedGoals };
  });
}

export default function RealityChecksPanel({ model }) {
  const { C: d } = useTheme();
  const { run, status, results, progress, error } = useBatchSimulation();
  const [cases, setCases] = useState(null); // the case metadata for the runs that produced `results`
  const [selected, setSelected] = useState(null); // Set<variableId> | null (null = "not yet initialised")
  const [expanded, setExpanded] = useState(null); // index of the drilled-into row, or null

  const overridable = useMemo(() => listOverridableVariables(model).filter(v => v.kind === 'constant'), [model]);
  const capped = overridable.slice(0, VARIABLE_CAP);
  const truncatedCount = overridable.length - capped.length;

  const selectedIds = selected ?? new Set(capped.map(v => v.id));

  function toggle(id) {
    setSelected(prev => {
      const next = new Set(prev ?? capped.map(v => v.id));
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function handleRun() {
    setExpanded(null);
    const chosen = capped.filter(v => selectedIds.has(v.id));
    const config = buildBatteryConfig(model);
    const { runs, cases: builtCases } = buildExtremeConditionsRuns(model, config, chosen);
    setCases(builtCases);
    run(runs);
  }

  const rows = status === 'complete' && results && cases
    ? buildBatteryRows(cases, results, model.goals || [], model)
    : null;
  const anyFailure = rows?.some(r => r.error || r.nonFinite || r.nonNegativeViolation || r.failedGoals.length > 0);

  return (
    <div style={{ width: '100%', boxSizing: 'border-box', maxWidth: '100%', margin: '0 auto 16px', padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm, flexWrap: 'wrap', gap: t.space.sm }}>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted }}>
          {`Reality Checks (${selectedIds.size} of ${capped.length}${truncatedCount > 0 ? ` shown of ${overridable.length}` : ''} parameters)`}
        </span>
        <button
          onClick={handleRun} disabled={status === 'running' || selectedIds.size === 0}
          style={{ padding: '3px 10px', fontSize: t.fontSize.xs, color: d.accentText, background: d.accent, border: 'none', borderRadius: t.radius.sm, cursor: 'pointer', opacity: status === 'running' ? 0.6 : 1 }}
        >{status === 'running' ? `Running ${progress.done}/${progress.total}…` : '▶ Run battery'}</button>
      </div>

      {capped.length === 0 && <p style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No constants to stress-test. Add a constant to the model first.</p>}

      {truncatedCount > 0 && (
        <p style={{ fontSize: t.fontSize.xs, color: d.warning, marginTop: 0 }}>
          {`Only the first ${VARIABLE_CAP} of ${overridable.length} constants are shown — the rest were left out of this battery.`}
        </p>
      )}

      {capped.length > 0 && !rows && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm, marginBottom: t.space.sm }}>
          {capped.map(v => (
            <label key={v.id} style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer' }}>
              <input type="checkbox" checked={selectedIds.has(v.id)} onChange={() => toggle(v.id)} />
              {v.name}
            </label>
          ))}
        </div>
      )}

      {status === 'error' && (
        <div role="alert" style={{ fontSize: t.fontSize.xs, color: d.danger, marginTop: t.space.sm }}>{`Battery failed to run: ${error}`}</div>
      )}

      {rows && (
        <div>
          <p style={{ fontSize: t.fontSize.xs, color: anyFailure ? d.danger : d.success, fontWeight: t.fontWeight.medium, margin: '4px 0 8px' }}>
            {anyFailure ? 'One or more cases flagged a structural issue — see below.' : 'No structural issues found across every case tested.'}
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: t.fontSize.xs }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${d.border}` }}>
                  <th style={{ textAlign: 'left', padding: '4px 6px', color: d.textMuted }}>Case</th>
                  <th style={{ textAlign: 'center', padding: '4px 6px', color: d.textMuted }} title="The run completed without error">Ran</th>
                  <th style={{ textAlign: 'center', padding: '4px 6px', color: d.textMuted }} title="No NaN/Infinity anywhere in the output">Finite</th>
                  <th style={{ textAlign: 'center', padding: '4px 6px', color: d.textMuted }} title="No non-negative stock was clamped">No clamp</th>
                  <th style={{ textAlign: 'center', padding: '4px 6px', color: d.textMuted }} title="Every always/never assertion goal still held">Goals</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <Fragment key={r.label}>
                    <tr
                      onClick={() => setExpanded(expanded === i ? null : i)}
                      style={{ borderBottom: `1px solid ${d.border}`, cursor: 'pointer' }}
                    >
                      <td style={{ padding: '4px 6px', color: d.text }}>{r.label}</td>
                      <td style={{ textAlign: 'center', padding: '4px 6px' }}><StatusIcon ok={!r.error} d={d} /></td>
                      <td style={{ textAlign: 'center', padding: '4px 6px' }}>{r.error ? '—' : <StatusIcon ok={!r.nonFinite} d={d} />}</td>
                      <td style={{ textAlign: 'center', padding: '4px 6px' }}>{r.error ? '—' : <StatusIcon ok={!r.nonNegativeViolation} warn={r.nonNegativeViolation} d={d} />}</td>
                      <td style={{ textAlign: 'center', padding: '4px 6px' }}>{r.error ? '—' : <StatusIcon ok={r.failedGoals.length === 0} d={d} />}</td>
                    </tr>
                    {expanded === i && (
                      <tr>
                        <td colSpan={5} style={{ padding: '6px 10px', background: d.bg, fontSize: t.fontSize.xs, color: d.textMuted }}>
                          {r.error && <div style={{ color: d.danger }}>{r.error}</div>}
                          {!r.error && r.result?.warnings?.length > 0 && (
                            <div style={{ marginBottom: '4px' }}>{r.result.warnings.map((w, wi) => <div key={wi}>{w}</div>)}</div>
                          )}
                          {!r.error && r.failedGoals.length > 0 && (
                            <div>
                              {r.failedGoals.map(g => (
                                <div key={g.id} style={{ color: d.danger }}>
                                  {`${g.label || g.variableId}: ${g.metric} ${g.operator} ${g.target}${g.violatedAt != null ? ` — first violated at t=${g.violatedAt}${g.violatedElement ? ` [${g.violatedElement}]` : ''}` : ''}`}
                                </div>
                              ))}
                            </div>
                          )}
                          {!r.error && !r.nonFinite && !r.nonNegativeViolation && r.failedGoals.length === 0 && (r.result?.warnings?.length ?? 0) === 0 && (
                            <div>Clean — no warnings, no failed assertions.</div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
