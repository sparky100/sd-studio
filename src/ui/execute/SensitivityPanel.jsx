import { useState, useEffect } from 'react';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import t from '../shared/tokens.js';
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
  const [paramId, setParamId] = useState(overridables[0]?.id || '');
  const [outputId, setOutputId] = useState((model.experimentDefaults?.outputVariables || [])[0] || outputs[0]?.id || '');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [steps, setSteps] = useState(5);
  const [hiddenKeys, setHiddenKeys] = useState(new Set());
  const { run, status, results, progress, error } = useBatchSimulation();

  const param = overridables.find(v => v.id === paramId);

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

  function handleRun() {
    if (!param || min === '' || max === '' || !outputId) return;
    setHiddenKeys(new Set());
    const minV = Number(min), maxV = Number(max);
    const values = linspace(minV, maxV, Math.max(2, Math.min(10, Number(steps) || 5)));
    const ed = model.experimentDefaults || {};
    const config = {
      stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
      integrationMethod: ed.integrationMethod || 'rk4',
      warmupPeriod: ed.warmupPeriod || 0, seed: ed.seed ?? 42,
      stochasticTerms: !!ed.stochasticTerms,
      outputVariables: Array.from(new Set([...(ed.outputVariables || []), outputId])),
    };
    const runs = values.map(v => ({
      label: `${param.name} = ${Math.round(v * 1000) / 1000}`,
      modelJson: applyOverrides(model, { [paramId]: v }).model,
      config,
    }));
    run(runs);
  }

  useEffect(() => {
    if (status === 'complete' && results && param) {
      const outputName = outputs.find(o => o.id === outputId)?.name || outputId;
      onResults?.({
        parameterName: param.name, min: Number(min), max: Number(max),
        outputName, results,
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
            <span style={{ ...labelStyle, color: d.textMuted }}>Steps</span>
            <input type="number" min={2} max={10} value={steps} onChange={e => setSteps(e.target.value)} style={selectStyle} />
          </div>
        </div>

        <button
          onClick={handleRun}
          disabled={status === 'running' || !outputId || min === '' || max === ''}
          style={{
            padding: '9px 20px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md,
            cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
            opacity: status === 'running' ? 0.6 : 1, marginBottom: t.space.lg,
          }}
        >{status === 'running' ? `Running ${progress.done}/${progress.total}…` : '▶ Run Sensitivity Sweep'}</button>

        {status === 'error' && (
          <div
            role="alert"
            style={{ background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.danger }}
          >{`Sensitivity run failed: ${error}`}</div>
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
