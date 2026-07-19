import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Subscripted variables are excluded — sensitivity/scenario charting of array
// outputs isn't supported yet (see docs/decisions/ADR-004-subscripts.md).
function outputCandidates(model) {
  return [
    ...(model.stocks || []).filter(v => !v.subscript).map(v => ({ id: v.id, name: v.name, kind: 'Stock' })),
    ...(model.flows || []).filter(v => !v.subscript).map(v => ({ id: v.id, name: v.name, kind: 'Flow' })),
    ...(model.auxiliaries || []).filter(v => !v.subscript).map(v => ({ id: v.id, name: v.name, kind: 'Auxiliary' })),
  ];
}

export function linspace(min, max, steps) {
  if (steps <= 1) return [min];
  const out = [];
  for (let i = 0; i < steps; i++) out.push(min + (i * (max - min)) / (steps - 1));
  return out;
}

export function buildOverlayChartData(runResults, outputId) {
  const ok = runResults.filter(r => r.result);
  if (ok.length === 0) return [];
  const timeAxis = ok[0].result.timeAxis;
  return timeAxis.map((time, i) => {
    const row = { time: Math.round(time * 1000) / 1000 };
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
  const { run, status, results, progress, error } = useBatchSimulation();

  const param = overridables.find(v => v.id === paramId);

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
    return React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm, padding: t.space.lg } },
      'No constants or stocks to sweep. Add a constant to the model first.');
  }

  const chartData = status === 'complete' && results ? buildOverlayChartData(results, outputId) : [];
  const okResults = results ? results.filter(r => r.result) : [];
  const failedResults = results ? results.filter(r => r.error) : [];

  return React.createElement('div', { style: { padding: t.space.lg, display: 'flex', justifyContent: 'center' } },
    React.createElement('div', { style: { width: '100%', maxWidth: '900px' } },
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: t.space.md, maxWidth: '760px', marginBottom: t.space.lg } },
      React.createElement('div', null,
        React.createElement('span', { style: { ...labelStyle, color: d.textMuted } }, 'Parameter'),
        React.createElement('select', { value: paramId, onChange: e => { setParamId(e.target.value); setMin(''); setMax(''); }, style: selectStyle },
          ...overridables.map(v => React.createElement('option', { key: v.id, value: v.id }, `${v.name} (${v.kind})`)),
        ),
      ),
      React.createElement('div', null,
        React.createElement('span', { style: { ...labelStyle, color: d.textMuted } }, 'Output to chart'),
        React.createElement('select', { value: outputId, onChange: e => setOutputId(e.target.value), style: selectStyle },
          ...outputs.map(v => React.createElement('option', { key: v.id, value: v.id }, `${v.name} (${v.kind})`)),
        ),
      ),
      React.createElement('div', null,
        React.createElement('span', { style: { ...labelStyle, color: d.textMuted } }, 'Min'),
        React.createElement('input', { type: 'number', step: 'any', value: min, onChange: e => setMin(e.target.value), style: selectStyle }),
      ),
      React.createElement('div', null,
        React.createElement('span', { style: { ...labelStyle, color: d.textMuted } }, 'Max'),
        React.createElement('input', { type: 'number', step: 'any', value: max, onChange: e => setMax(e.target.value), style: selectStyle }),
      ),
      React.createElement('div', null,
        React.createElement('span', { style: { ...labelStyle, color: d.textMuted } }, 'Steps'),
        React.createElement('input', { type: 'number', min: 2, max: 10, value: steps, onChange: e => setSteps(e.target.value), style: selectStyle }),
      ),
    ),

    React.createElement('button', {
      onClick: handleRun,
      disabled: status === 'running' || !outputId || min === '' || max === '',
      style: {
        padding: '9px 20px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md,
        cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
        opacity: status === 'running' ? 0.6 : 1, marginBottom: t.space.lg,
      },
    }, status === 'running' ? `Running ${progress.done}/${progress.total}…` : '▶ Run Sensitivity Sweep'),

    status === 'error' && React.createElement('div', {
      role: 'alert', style: { background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.danger },
    }, `Sensitivity run failed: ${error}`),

    status === 'complete' && chartData.length > 0 && React.createElement('div', null,
      React.createElement(ResponsiveContainer, { width: '100%', height: 320 },
        React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
          React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: d.chartGrid }),
          React.createElement(XAxis, { dataKey: 'time', stroke: d.textMuted, tick: { fontSize: 11, fill: d.textMuted } }),
          React.createElement(YAxis, { stroke: d.textMuted, tick: { fontSize: 11, fill: d.textMuted } }),
          React.createElement(Tooltip, { contentStyle: { fontSize: '12px', background: d.surfaceAlt, border: `1px solid ${d.border}`, color: d.text } }),
          React.createElement(Legend, { wrapperStyle: { fontSize: '12px', color: d.textMuted } }),
          ...okResults.map((r, i) => React.createElement(Line, {
            key: r.label, type: 'monotone', dataKey: r.label,
            stroke: t.chartColors[i % t.chartColors.length], strokeWidth: 2, dot: false,
          })),
        ),
      ),
      React.createElement('div', { style: { overflowX: 'auto', marginTop: t.space.lg } },
        React.createElement('table', { style: { borderCollapse: 'collapse', fontSize: t.fontSize.xs, width: '100%' } },
          React.createElement('thead', null,
            React.createElement('tr', null,
              React.createElement('th', { style: sensTh }, 'Run'),
              React.createElement('th', { style: sensTh }, 'Final value'),
              React.createElement('th', { style: sensTh }, 'Min'),
              React.createElement('th', { style: sensTh }, 'Max'),
            ),
          ),
          React.createElement('tbody', null,
            ...okResults.map(r => {
              const vals = r.result.timeSeries[outputId] || [];
              const final = vals.at(-1);
              const lo = vals.length ? Math.min(...vals) : null;
              const hi = vals.length ? Math.max(...vals) : null;
              return React.createElement('tr', { key: r.label },
                React.createElement('td', { style: { ...sensTd, whiteSpace: 'nowrap' } }, r.label),
                React.createElement('td', { style: sensTd }, typeof final === 'number' ? final.toFixed(4) : '—'),
                React.createElement('td', { style: sensTd }, typeof lo === 'number' ? lo.toFixed(4) : '—'),
                React.createElement('td', { style: sensTd }, typeof hi === 'number' ? hi.toFixed(4) : '—'),
              );
            }),
          ),
        ),
      ),
      failedResults.length > 0 && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.xs, marginTop: t.space.sm } },
        `${failedResults.length} run(s) failed validation: ${failedResults.map(r => r.label).join(', ')}`),
      ),
    ),
  );
}
