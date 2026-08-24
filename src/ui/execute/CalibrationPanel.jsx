import { useState, useMemo } from 'react';
import { useCalibration } from './useCalibration.js';
import { listOverridableVariables, applyOverrides } from '../../engine/applyOverrides.js';
import { gatherTargets, compareEmpiricalData } from '../../engine/compareData.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconCheck, IconAlertTriangle } from '../shared/Icon.jsx';

const DEFAULT_MAX_EVALUATIONS = 500;
const DEFAULT_RESTARTS = 3;

// Default bounds for a parameter with no min/max of its own — ±10x its
// current value, per the plan. A zero-valued constant has no meaningful
// "10x" (0 * 10 = 0, a zero-width bound that would make it un-calibratable)
// so it falls back to a small fixed span instead.
function defaultBounds(value) {
  const v = Number(value) || 0;
  if (v === 0) return { min: -1, max: 1 };
  const span = Math.abs(v) * 10;
  return v > 0 ? { min: 0, max: v + span } : { min: v - span, max: 0 };
}

// 4D (FN-12): parameter calibration — pick parameters + bounds, run
// Nelder-Mead against the model's own empirical data (evidence/reference-
// mode backing links), then explicitly apply the best fit back into the
// model. Never auto-applies — see the Apply button below.
export default function CalibrationPanel({ model, result, onChange }) {
  const { C: d } = useTheme();
  const { run, cancel, status, outcome, progress, error } = useCalibration();

  const overridable = useMemo(() => listOverridableVariables(model).filter(v => v.kind === 'constant'), [model]);
  const targets = useMemo(() => gatherTargets(model), [model]);
  const baselineFit = useMemo(() => (result ? compareEmpiricalData(model, result) : { comparisons: [] }), [model, result]);

  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bounds, setBounds] = useState({}); // id -> { min, max }
  const [maxEvaluations, setMaxEvaluations] = useState(DEFAULT_MAX_EVALUATIONS);
  const [restarts, setRestarts] = useState(DEFAULT_RESTARTS);
  const [applied, setApplied] = useState(false);

  function boundsFor(v) {
    if (bounds[v.id]) return bounds[v.id];
    const constant = (model.constants || []).find(c => c.id === v.baseId);
    if (constant?.min != null && constant?.max != null) return { min: constant.min, max: constant.max };
    return defaultBounds(v.value);
  }

  function toggle(id) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function setBound(id, field, value) {
    setBounds(prev => ({ ...prev, [id]: { ...boundsFor({ id, baseId: id, value: 0 }), ...prev[id], [field]: Number(value) } }));
  }

  function handleRun() {
    setApplied(false);
    const paramSpecs = [...selectedIds].map(id => {
      const v = overridable.find(o => o.id === id);
      const b = boundsFor(v);
      return { id, min: b.min, max: b.max };
    });
    const config = { ...model.experimentDefaults, outputVariables: model.experimentDefaults?.outputVariables || [] };
    run(model, paramSpecs, config, { maxEvaluations: Number(maxEvaluations), restarts: Number(restarts), seed: 42 });
  }

  function handleApply() {
    if (!outcome?.bestParams) return;
    const { model: nextModel } = applyOverrides(model, outcome.bestParams);
    onChange?.(nextModel);
    setApplied(true);
  }

  const running = status === 'running';
  const canRun = selectedIds.size > 0 && targets.length > 0 && !running;

  return (
    <div style={{ padding: t.space.lg, fontFamily: t.fontFamily }}>
      <h3 style={{ fontSize: t.fontSize.md, fontWeight: t.fontWeight.semibold, color: d.text, margin: `0 0 ${t.space.sm}` }}>Calibration</h3>
      <p style={{ fontSize: t.fontSize.sm, color: d.textMuted, marginBottom: t.space.lg }}>
        Search for the parameter values that best fit this model's empirical data (evidence and reference-mode backing links), using Nelder-Mead simplex optimisation.
      </p>

      {targets.length === 0 ? (
        <div style={{ padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: t.fontSize.sm, marginBottom: t.space.lg }}>
          No empirical data attached to any variable yet — attach data points to an evidence record or sketch a reference mode and back a variable with it before calibrating.
        </div>
      ) : (
        <div style={{ marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.textMuted }}>
          {`${targets.length} empirical target${targets.length === 1 ? '' : 's'} will drive the fit: ${targets.map(tg => tg.name).join(', ')}.`}
        </div>
      )}

      <h4 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.sm }}>Parameters</h4>
      {overridable.length === 0 ? (
        <p style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No constants in this model to calibrate.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.xs, marginBottom: t.space.lg }}>
          {overridable.map(v => {
            const b = boundsFor(v);
            const checked = selectedIds.has(v.id);
            return (
              <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '4px 0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, fontSize: t.fontSize.sm, color: d.text, cursor: 'pointer' }}>
                  <input type="checkbox" checked={checked} onChange={() => toggle(v.id)} />
                  {v.name}
                </label>
                {checked && (
                  <>
                    <input
                      type="number" value={b.min} onChange={e => setBound(v.id, 'min', e.target.value)}
                      aria-label={`${v.name} minimum`}
                      style={{ width: '80px', padding: '4px 6px', fontSize: t.fontSize.xs, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, color: d.text }}
                    />
                    <span style={{ color: d.textMuted, fontSize: t.fontSize.xs }}>to</span>
                    <input
                      type="number" value={b.max} onChange={e => setBound(v.id, 'max', e.target.value)}
                      aria-label={`${v.name} maximum`}
                      style={{ width: '80px', padding: '4px 6px', fontSize: t.fontSize.xs, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, color: d.text }}
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: t.space.md, marginBottom: t.space.lg, flexWrap: 'wrap' }}>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Max evaluations{' '}
          <input type="number" min="10" max="2000" value={maxEvaluations} onChange={e => setMaxEvaluations(e.target.value)} style={{ width: '80px', padding: '4px 6px', fontSize: t.fontSize.xs, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, color: d.text }} />
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Restarts{' '}
          <input type="number" min="1" max="10" value={restarts} onChange={e => setRestarts(e.target.value)} style={{ width: '60px', padding: '4px 6px', fontSize: t.fontSize.xs, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, color: d.text }} />
        </label>
      </div>

      <div style={{ display: 'flex', gap: t.space.sm, alignItems: 'center', marginBottom: t.space.lg }}>
        <button
          onClick={handleRun}
          disabled={!canRun}
          style={{ padding: '9px 20px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: canRun ? 'pointer' : 'default', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base, opacity: canRun ? 1 : 0.5 }}
        >{running ? 'Calibrating…' : 'Run calibration'}</button>
        {running && (
          <button onClick={cancel} style={{ padding: '9px 16px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', color: d.text, cursor: 'pointer', fontSize: t.fontSize.sm }}>Cancel</button>
        )}
        {running && (
          <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
            {`${progress.evaluations}/${progress.total} evaluations · best payoff so far: ${Number.isFinite(progress.bestPayoff) ? progress.bestPayoff.toExponential(2) : '—'}`}
          </span>
        )}
      </div>

      {error && (
        <div role="alert" style={{ padding: t.space.md, background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, color: d.danger, fontSize: t.fontSize.sm, marginBottom: t.space.lg }}>
          {`Calibration error: ${error}`}
        </div>
      )}

      {outcome && (status === 'complete' || status === 'cancelled') && (
        <div>
          <h4 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.sm, display: 'flex', alignItems: 'center', gap: t.space.xs }}>
            Results
            {status === 'cancelled' && <span style={{ fontSize: t.fontSize.xs, color: d.warning, fontWeight: t.fontWeight.normal }}>(cancelled — best point found before stopping)</span>}
            {!outcome.converged && <span title="The evaluation budget ran out before the search settled — this is the best point found, not necessarily a stable optimum." style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.textMuted, fontWeight: t.fontWeight.normal }}><IconAlertTriangle size={11} />did not fully converge</span>}
          </h4>

          {outcome.subscriptedTargetsSkipped.length > 0 && (
            <div style={{ padding: t.space.sm, background: d.warning + '18', border: `1px solid ${d.warning}`, borderRadius: t.radius.md, color: d.warning, fontSize: t.fontSize.xs, marginBottom: t.space.md }}>
              {`Skipped (subscripted, not yet supported by calibration): ${outcome.subscriptedTargetsSkipped.join(', ')}.`}
            </div>
          )}

          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: t.space.md, fontSize: t.fontSize.sm }}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${d.border}` }}>
                <th style={{ textAlign: 'left', padding: '6px', color: d.textMuted }}>Parameter</th>
                <th style={{ textAlign: 'right', padding: '6px', color: d.textMuted }}>Best-fit value</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(outcome.bestParams).map(([id, value]) => (
                <tr key={id} style={{ borderBottom: `1px solid ${d.border}` }}>
                  <td style={{ padding: '6px', color: d.text }}>{overridable.find(v => v.id === id)?.name || id}</td>
                  <td style={{ textAlign: 'right', padding: '6px', color: d.text }}>{Number(value).toPrecision(6)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: t.space.md, fontSize: t.fontSize.sm }}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${d.border}` }}>
                <th style={{ textAlign: 'left', padding: '6px', color: d.textMuted }}>Target</th>
                <th style={{ textAlign: 'right', padding: '6px', color: d.textMuted }}>RMSE before</th>
                <th style={{ textAlign: 'right', padding: '6px', color: d.textMuted }}>RMSE after</th>
              </tr>
            </thead>
            <tbody>
              {outcome.comparisons.map(c => {
                const before = baselineFit.comparisons.find(b => b.variableId === c.variableId);
                return (
                  <tr key={c.variableId} style={{ borderBottom: `1px solid ${d.border}` }}>
                    <td style={{ padding: '6px', color: d.text }}>{c.name}</td>
                    <td style={{ textAlign: 'right', padding: '6px', color: d.textMuted }}>{before ? before.rmse.toExponential(3) : '—'}</td>
                    <td style={{ textAlign: 'right', padding: '6px', color: d.text, fontWeight: t.fontWeight.semibold }}>{c.rmse.toExponential(3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <button
            onClick={handleApply}
            style={{ padding: '8px 16px', border: `1px solid ${d.accent}`, borderRadius: t.radius.md, background: applied ? d.accent + '18' : 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, display: 'flex', alignItems: 'center', gap: '6px' }}
          >{applied ? <><IconCheck size={13} />Applied to model</> : 'Apply best fit to model'}</button>
        </div>
      )}
    </div>
  );
}
