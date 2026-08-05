import { useState, useEffect } from 'react';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import t, { lerpColor } from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { buildRow } from './chartRow.js';
import { isCalendarModeEnabled } from '../../engine/calendarTime.js';

// listOverridableVariables() returns lowercase semantic kinds ('constant' /
// 'stock-initial') — format them for display here rather than in the engine.
function overrideKindLabel(kind) {
  return kind === 'stock-initial' ? `${NODE_LABELS.stock.singular} (initial)` : NODE_LABELS.constant.singular;
}

// Subscripted variables are excluded — sensitivity/scenario charting of array
// outputs isn't supported yet (see docs/decisions/ADR-004-subscripts.md).
function outputCandidates(model) {
  return [
    ...(model.stocks || []).filter(v => !v.subscript).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.stock.singular, unit: v.units ?? v.outputUnits })),
    ...(model.flows || []).filter(v => !v.subscript).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.flow.singular, unit: v.units ?? v.outputUnits })),
    ...(model.auxiliaries || []).filter(v => !v.subscript).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.auxiliary.singular, unit: v.units ?? v.outputUnits })),
  ];
}

export function linspace(min, max, steps) {
  if (steps <= 1) return [min];
  const out = [];
  for (let i = 0; i < steps; i++) out.push(min + (i * (max - min)) / (steps - 1));
  return out;
}

// Each axis of a 2-parameter grid is capped tighter than a single-parameter
// sweep's 10 steps — runBatch executes strictly sequentially in the worker,
// so total runs (stepsA * stepsB) must stay bounded (max 36 at 6x6).
export const MAX_STEPS_2D = 6;

// Cartesian product of two linspace axes, A outer / B inner. This fixes the
// flat-array index convention buildHeatmapGrid relies on to reshape results.
export function build2DRuns(paramA, valuesA, paramB, valuesB, model, config) {
  const runs = [];
  for (const a of valuesA) {
    for (const b of valuesB) {
      runs.push({
        label: `${paramA.name}=${Math.round(a * 1000) / 1000}, ${paramB.name}=${Math.round(b * 1000) / 1000}`,
        modelJson: applyOverrides(model, { [paramA.id]: a, [paramB.id]: b }).model,
        config,
      });
    }
  }
  return runs;
}

export const HEATMAP_STATS = {
  final: vals => vals.at(-1),
  // Not Math.min/max(...vals): each vals here is one heatmap cell's full
  // run time series, and spreading it as call arguments blows V8's
  // call-stack limit past roughly 100k elements.
  min: vals => vals.reduce((a, b) => Math.min(a, b), Infinity),
  max: vals => vals.reduce((a, b) => Math.max(a, b), -Infinity),
};

// Reshapes runBatch's order-preserving flat `results` (built by build2DRuns,
// A outer / B inner) into a stepsB x stepsA grid: grid[ib][ia] = { value, label, error }.
export function buildHeatmapGrid(results, outputId, stepsA, stepsB, statFn) {
  const grid = [];
  for (let ib = 0; ib < stepsB; ib++) {
    const row = [];
    for (let ia = 0; ia < stepsA; ia++) {
      const r = results[ia * stepsB + ib];
      if (!r || r.error) { row.push({ value: null, label: r?.label, error: r?.error }); continue; }
      const vals = r.result.timeSeries[outputId] || [];
      row.push({ value: vals.length ? statFn(vals) : null, label: r.label });
    }
    grid.push(row);
  }
  return grid;
}

// Ignores null cells (failed runs) when computing the shading domain.
export function gridValueRange(grid) {
  // Number.isFinite, not typeof v === 'number': a run that completes
  // without an explicit error can still produce NaN/Infinity in its result
  // (a sweep is specifically designed to probe extreme parameter values,
  // exactly where a model is likely to divide by zero or blow up) — typeof
  // NaN is 'number', so it slipped through here and poisoned Math.min/max
  // (and therefore heatmapCellColor's lerp) for the WHOLE grid, not just
  // that one cell.
  const vals = grid.flat().map(c => c.value).filter(v => Number.isFinite(v));
  if (vals.length === 0) return { min: 0, max: 0 };
  return { min: Math.min(...vals), max: Math.max(...vals) };
}

// theme = the `d` object from useTheme(). Sequential ramp (not diverging) —
// these are absolute output values with no inherent zero/baseline to diverge around.
export function heatmapCellColor(value, gridMin, gridMax, theme) {
  // Number.isFinite, not typeof value !== 'number': gridValueRange already
  // excludes a NaN/Infinity cell from gridMin/gridMax, but that cell's OWN
  // value can still be NaN — without this it would still reach the lerp
  // below and produce an invalid rgb(NaN, NaN, NaN) for just that cell.
  if (!Number.isFinite(value) || gridMin === gridMax) return theme.surfaceAlt;
  return lerpColor(theme.surfaceAlt, theme.accent, (value - gridMin) / (gridMax - gridMin));
}

export function buildOverlayChartData(runResults, outputId, experimentDefaults) {
  const ok = runResults.filter(r => r.result);
  if (ok.length === 0) return [];
  const timeAxis = ok[0].result.timeAxis;
  return timeAxis.map((time, i) => {
    const row = buildRow(time, experimentDefaults);
    for (const r of ok) {
      const v = r.result.timeSeries[outputId]?.[i];
      row[r.label] = typeof v === 'number' ? Math.round(v * 10000) / 10000 : null;
    }
    return row;
  });
}

const labelStyle = { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs };

export default function SensitivityPanel({ model, onResults }) {
  const { C: d } = useTheme();
  const selectStyle = { width: '100%', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text, boxSizing: 'border-box' };
  const sensTh = { textAlign: 'left', padding: '5px 12px', borderBottom: `1px solid ${d.border}`, fontWeight: t.fontWeight.semibold, color: d.text };
  const sensTd = { padding: '4px 12px', borderBottom: `1px solid ${d.border}`, color: d.textMuted };

  const overridables = listOverridableVariables(model);
  const outputs = outputCandidates(model);
  const canSweep2D = overridables.length >= 2;
  const [paramId, setParamId] = useState(overridables[0]?.id || '');
  const [outputId, setOutputId] = useState((model.experimentDefaults?.outputVariables || [])[0] || outputs[0]?.id || '');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [steps, setSteps] = useState(5);
  const [twoParamMode, setTwoParamMode] = useState(false);
  const [paramBId, setParamBId] = useState(overridables.find(v => v.id !== overridables[0]?.id)?.id || '');
  const [minB, setMinB] = useState('');
  const [maxB, setMaxB] = useState('');
  const [stepsB, setStepsB] = useState(5);
  const [statKey, setStatKey] = useState('final');
  const [gridDims, setGridDims] = useState(null);
  const [hiddenKeys, setHiddenKeys] = useState(new Set());
  const { run, status, results, progress, error } = useBatchSimulation();

  const param = overridables.find(v => v.id === paramId);
  const paramB = overridables.find(v => v.id === paramBId);
  const paramBCandidates = overridables.filter(v => v.id !== paramId);

  function toggleKey(key) {
    setHiddenKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  useEffect(() => {
    if (param && min === '' && max === '') {
      const base = param.value || 1;
      setMin(String(Math.round((base * 0.5) * 1000) / 1000));
      setMax(String(Math.round((base * 1.5) * 1000) / 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramId]);

  useEffect(() => {
    if (twoParamMode && paramB && minB === '' && maxB === '') {
      const base = paramB.value || 1;
      setMinB(String(Math.round((base * 0.5) * 1000) / 1000));
      setMaxB(String(Math.round((base * 1.5) * 1000) / 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramBId, twoParamMode]);

  // Parameter A changed to whatever Parameter B was pointing at — reassign B.
  useEffect(() => {
    if (paramBId === paramId) {
      const alt = overridables.find(v => v.id !== paramId);
      if (alt) { setParamBId(alt.id); setMinB(''); setMaxB(''); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramId]);

  // Model shrank to <2 sweepable variables while 2-param mode was on.
  useEffect(() => {
    if (!canSweep2D && twoParamMode) setTwoParamMode(false);
  }, [canSweep2D, twoParamMode]);

  function handleRun() {
    if (!param || min === '' || max === '' || !outputId) return;
    if (twoParamMode && (!paramB || minB === '' || maxB === '')) return;
    setHiddenKeys(new Set());
    const ed = model.experimentDefaults || {};
    const config = {
      stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
      integrationMethod: ed.integrationMethod || 'rk4',
      warmupPeriod: ed.warmupPeriod || 0, seed: ed.seed ?? 42,
      stochasticTerms: !!ed.stochasticTerms,
      outputVariables: Array.from(new Set([...(ed.outputVariables || []), outputId])),
    };

    if (twoParamMode) {
      const stepsA = Math.max(2, Math.min(MAX_STEPS_2D, Number(steps) || 5));
      const stepsBClamped = Math.max(2, Math.min(MAX_STEPS_2D, Number(stepsB) || 5));
      const valuesA = linspace(Number(min), Number(max), stepsA);
      const valuesB = linspace(Number(minB), Number(maxB), stepsBClamped);
      setGridDims({ stepsA, stepsB: stepsBClamped, valuesA, valuesB, paramAName: param.name, paramBName: paramB.name });
      run(build2DRuns(param, valuesA, paramB, valuesB, model, config));
    } else {
      setGridDims(null);
      const values = linspace(Number(min), Number(max), Math.max(2, Math.min(10, Number(steps) || 5)));
      run(values.map(v => ({
        label: `${param.name} = ${Math.round(v * 1000) / 1000}`,
        modelJson: applyOverrides(model, { [paramId]: v }).model,
        config,
      })));
    }
  }

  useEffect(() => {
    if (status === 'complete' && results && param) {
      const outputName = outputs.find(o => o.id === outputId)?.name || outputId;
      const minUsed = gridDims ? gridDims.valuesA[0] : Number(min);
      const maxUsed = gridDims ? gridDims.valuesA[gridDims.valuesA.length - 1] : Number(max);
      onResults?.({
        parameterName: param.name, min: minUsed, max: maxUsed,
        outputName, results,
        ...(gridDims ? {
          parameterBName: gridDims.paramBName,
          minB: gridDims.valuesB[0],
          maxB: gridDims.valuesB[gridDims.valuesB.length - 1],
        } : {}),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (overridables.length === 0) {
    return (
      <p style={{ color: d.textMuted, fontSize: t.fontSize.sm, padding: t.space.lg }}>
        {`No ${NODE_LABELS.constant.plural.toLowerCase()} or ${NODE_LABELS.stock.plural.toLowerCase()} to sweep. Add a constant to the model first.`}
      </p>
    );
  }

  const chartData = status === 'complete' && results ? buildOverlayChartData(results, outputId, model.experimentDefaults) : [];
  const okResults = results ? results.filter(r => r.result) : [];
  const failedResults = results ? results.filter(r => r.error) : [];
  const heatmapGrid = status === 'complete' && results && gridDims
    ? buildHeatmapGrid(results, outputId, gridDims.stepsA, gridDims.stepsB, HEATMAP_STATS[statKey])
    : null;
  const heatmapRange = heatmapGrid ? gridValueRange(heatmapGrid) : { min: 0, max: 0 };

  const previewRunCount = twoParamMode
    ? Math.max(2, Math.min(MAX_STEPS_2D, Number(steps) || 5)) * Math.max(2, Math.min(MAX_STEPS_2D, Number(stepsB) || 5))
    : Math.max(2, Math.min(10, Number(steps) || 5));

  return (
    <div style={{ padding: t.space.lg, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '900px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: t.space.md, maxWidth: '760px', marginBottom: t.space.lg }}>
          <div>
            <span style={{ ...labelStyle, color: d.textMuted }}>Parameter</span>
            <select value={paramId} onChange={e => { setParamId(e.target.value); setMin(''); setMax(''); }} style={selectStyle}>
              {overridables.map(v => <option key={v.id} value={v.id}>{`${v.name} (${overrideKindLabel(v.kind)})`}</option>)}
            </select>
          </div>
          <div>
            <span style={{ ...labelStyle, color: d.textMuted }}>Output to chart</span>
            <select value={outputId} onChange={e => setOutputId(e.target.value)} style={selectStyle}>
              {outputs.map(v => <option key={v.id} value={v.id}>{`${v.name} (${v.kind})`}</option>)}
            </select>
          </div>
          <div>
            <span style={{ ...labelStyle, color: d.textMuted }}>Min</span>
            <input type="number" step="any" value={min} onChange={e => setMin(e.target.value)} style={selectStyle} />
          </div>
          <div>
            <span style={{ ...labelStyle, color: d.textMuted }}>Max</span>
            <input type="number" step="any" value={max} onChange={e => setMax(e.target.value)} style={selectStyle} />
          </div>
          <div>
            <span style={{ ...labelStyle, color: d.textMuted }}>Steps{twoParamMode ? ' (A)' : ''}</span>
            <input type="number" min={2} max={twoParamMode ? MAX_STEPS_2D : 10} value={steps} onChange={e => setSteps(e.target.value)} style={selectStyle} />
          </div>
        </div>

        {canSweep2D && (
          <label style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, fontSize: t.fontSize.sm, color: d.text, marginBottom: t.space.md, cursor: 'pointer' }}>
            <input type="checkbox" checked={twoParamMode} onChange={e => setTwoParamMode(e.target.checked)} />
            Sweep a second parameter
          </label>
        )}

        {twoParamMode && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: t.space.md, maxWidth: '760px', marginBottom: t.space.lg }}>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Parameter B</span>
              <select value={paramBId} onChange={e => { setParamBId(e.target.value); setMinB(''); setMaxB(''); }} style={selectStyle}>
                {paramBCandidates.map(v => <option key={v.id} value={v.id}>{`${v.name} (${overrideKindLabel(v.kind)})`}</option>)}
              </select>
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Min (B)</span>
              <input type="number" step="any" value={minB} onChange={e => setMinB(e.target.value)} style={selectStyle} />
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Max (B)</span>
              <input type="number" step="any" value={maxB} onChange={e => setMaxB(e.target.value)} style={selectStyle} />
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Steps (B)</span>
              <input type="number" min={2} max={MAX_STEPS_2D} value={stepsB} onChange={e => setStepsB(e.target.value)} style={selectStyle} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: t.space.md, marginBottom: t.space.lg, flexWrap: 'wrap' }}>
          <button
            onClick={handleRun}
            disabled={status === 'running' || !outputId || min === '' || max === '' || (twoParamMode && (minB === '' || maxB === ''))}
            style={{
              padding: '9px 20px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md,
              cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
              opacity: status === 'running' ? 0.6 : 1,
            }}
          >{status === 'running' ? `Running ${progress.done}/${progress.total}…` : '▶ Run Sensitivity Sweep'}</button>
          <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{`${previewRunCount} run(s)`}</span>
        </div>

        {status === 'error' && (
          <div
            role="alert"
            style={{ background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.danger }}
          >{`Sensitivity run failed: ${error}`}</div>
        )}

        {status === 'complete' && heatmapGrid && (
          <div style={{ marginBottom: t.space.lg }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.sm, flexWrap: 'wrap' }}>
              <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.textMuted }}>Heatmap value</span>
              <select value={statKey} onChange={e => setStatKey(e.target.value)} style={{ ...selectStyle, width: 'auto' }}>
                <option value="final">Final value</option>
                <option value="min">Min</option>
                <option value="max">Max</option>
              </select>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.xs }}>
                <thead>
                  <tr>
                    <th style={{ ...sensTh, minWidth: '90px' }}>{`${gridDims.paramBName} \\ ${gridDims.paramAName}`}</th>
                    {gridDims.valuesA.map((a, ia) => (
                      <th key={ia} style={{ ...sensTh, minWidth: '64px', textAlign: 'center' }}>{Math.round(a * 1000) / 1000}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmapGrid.map((row, ib) => (
                    <tr key={ib}>
                      <td style={{ ...sensTd, fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap' }}>{Math.round(gridDims.valuesB[ib] * 1000) / 1000}</td>
                      {row.map((cell, ia) => (
                        <td
                          key={ia}
                          title={cell.error ? `${cell.label}: ${cell.error}` : cell.label}
                          style={{ ...sensTd, minWidth: '64px', textAlign: 'center', background: heatmapCellColor(cell.value, heatmapRange.min, heatmapRange.max, d) }}
                        >{typeof cell.value === 'number' ? cell.value.toFixed(2) : '—'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {status === 'complete' && chartData.length > 0 && (
          <div>
            <ResultsChart
              mode="overlay"
              data={chartData}
              series={okResults.map(r => ({ key: r.label, label: r.label, unit: outputs.find(o => o.id === outputId)?.unit }))}
              hiddenKeys={hiddenKeys}
              onToggleKey={toggleKey}
              xLabel={isCalendarModeEnabled(model?.experimentDefaults) ? 'Date' : undefined}
              dateMode={isCalendarModeEnabled(model?.experimentDefaults)}
              exportFilename={`sensitivity_${param?.name || 'sweep'}.png`}
            />
            <div style={{ overflowX: 'auto', marginTop: t.space.lg }}>
              <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.xs, width: '100%' }}>
                <thead>
                  <tr>
                    <th style={sensTh}>Run</th>
                    <th style={sensTh}>Final value</th>
                    <th style={sensTh}>Min</th>
                    <th style={sensTh}>Max</th>
                  </tr>
                </thead>
                <tbody>
                  {okResults.map(r => {
                    const vals = r.result.timeSeries[outputId] || [];
                    const final = vals.at(-1);
                    const lo = vals.length ? Math.min(...vals) : null;
                    const hi = vals.length ? Math.max(...vals) : null;
                    return (
                      <tr key={r.label}>
                        <td style={{ ...sensTd, whiteSpace: 'nowrap' }}>{r.label}</td>
                        <td style={sensTd}>{typeof final === 'number' ? final.toFixed(4) : '—'}</td>
                        <td style={sensTd}>{typeof lo === 'number' ? lo.toFixed(4) : '—'}</td>
                        <td style={sensTd}>{typeof hi === 'number' ? hi.toFixed(4) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {failedResults.length > 0 && (
              <p style={{ color: d.danger, fontSize: t.fontSize.xs, marginTop: t.space.sm }}>
                {`${failedResults.length} run(s) failed validation: ${failedResults.map(r => r.label).join(', ')}`}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
