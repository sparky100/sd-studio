import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import { getScenarios, createScenario, updateScenario, deleteScenario } from '../../db/models.js';
import t from '../shared/tokens.js';

const BASELINE_LABEL = 'Baseline';

function outputCandidates(model) {
  return [
    ...(model.stocks || []).map(v => ({ id: v.id, name: v.name, kind: 'Stock' })),
    ...(model.flows || []).map(v => ({ id: v.id, name: v.name, kind: 'Flow' })),
    ...(model.auxiliaries || []).map(v => ({ id: v.id, name: v.name, kind: 'Auxiliary' })),
  ];
}

// Overrides that reference a variable no longer present in the current model
// (e.g. deleted since the scenario was saved) — surfaced so the UI can warn.
export function staleOverrideIds(scenario, overridables) {
  const ids = new Set(overridables.map(v => v.id));
  return Object.keys(scenario.overrides || {}).filter(id => !ids.has(id));
}

export function buildScenarioRuns(model, baseConfig, scenarios) {
  const runs = [{ label: BASELINE_LABEL, modelJson: model, config: baseConfig }];
  for (const s of scenarios) {
    runs.push({ label: s.name, modelJson: applyOverrides(model, s.overrides || {}).model, config: baseConfig });
  }
  return runs;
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

const selectStyle = { width: '100%', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base };
const labelStyle = { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs };
const rowStyle = { display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '8px 0', borderBottom: `1px solid ${t.surface.border}` };
const btnStyle = { padding: '4px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs };

function NewScenarioForm({ model, onCreate, onCancel }) {
  const overridables = listOverridableVariables(model);
  const [name, setName] = useState('');
  const [checked, setChecked] = useState({});
  const [values, setValues] = useState({});

  function toggle(id, base) {
    setChecked(c => ({ ...c, [id]: !c[id] }));
    if (values[id] === undefined) setValues(v => ({ ...v, [id]: base }));
  }

  function submit() {
    const overrides = {};
    for (const id of Object.keys(checked)) {
      if (checked[id] && values[id] !== undefined && values[id] !== '') overrides[id] = Number(values[id]);
    }
    if (!name.trim() || Object.keys(overrides).length === 0) return;
    onCreate(name.trim(), overrides);
  }

  return React.createElement('div', { style: { border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg } },
    React.createElement('span', { style: labelStyle }, 'Scenario name'),
    React.createElement('input', { type: 'text', value: name, onChange: e => setName(e.target.value), placeholder: 'e.g. Aggressive expansion', style: { ...selectStyle, marginBottom: t.space.md } }),
    React.createElement('span', { style: labelStyle }, 'Parameter overrides'),
    React.createElement('div', { style: { marginBottom: t.space.md } },
      ...overridables.map(v => React.createElement('div', { key: v.id, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, padding: '6px 0' } },
        React.createElement('input', { type: 'checkbox', checked: !!checked[v.id], onChange: () => toggle(v.id, v.value) }),
        React.createElement('span', { style: { fontSize: t.fontSize.sm, flex: '1 1 140px', minWidth: 0 } }, `${v.name} (${v.kind})`),
        React.createElement('input', {
          type: 'number', step: 'any', disabled: !checked[v.id],
          value: values[v.id] ?? v.value,
          onChange: e => setValues(val => ({ ...val, [v.id]: e.target.value })),
          style: { width: '110px', flexShrink: 0, boxSizing: 'border-box', padding: '7px 8px', minHeight: '34px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm },
        }),
      )),
    ),
    React.createElement('div', { style: { display: 'flex', gap: t.space.sm } },
      React.createElement('button', { onClick: submit, style: { ...btnStyle, background: t.navy, color: t.white, border: 'none' } }, 'Save Scenario'),
      React.createElement('button', { onClick: onCancel, style: btnStyle }, 'Cancel'),
    ),
  );
}

export default function ScenarioPanel({ model, modelId, userId, onResults }) {
  const [scenarios, setScenarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [outputId, setOutputId] = useState((model.experimentDefaults?.outputVariables || [])[0] || outputCandidates(model)[0]?.id || '');
  const { run, status, results, progress, error } = useBatchSimulation();

  const outputs = outputCandidates(model);
  const overridables = listOverridableVariables(model);

  function reload() {
    setLoading(true);
    getScenarios(modelId).then(({ data }) => { setScenarios(data || []); setLoading(false); });
  }

  useEffect(reload, [modelId]);

  async function handleCreate(name, overrides) {
    await createScenario(modelId, userId, name, overrides);
    setShowForm(false);
    reload();
  }

  async function handleDelete(id) {
    await deleteScenario(id);
    setSelected(s => { const n = { ...s }; delete n[id]; return n; });
    reload();
  }

  function handleRunComparison() {
    const chosen = scenarios.filter(s => selected[s.id]);
    if (!outputId) return;
    const ed = model.experimentDefaults || {};
    const config = {
      stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
      integrationMethod: ed.integrationMethod || 'rk4',
      warmupPeriod: ed.warmupPeriod || 0, seed: ed.seed ?? 42,
      stochasticTerms: !!ed.stochasticTerms,
      outputVariables: Array.from(new Set([...(ed.outputVariables || []), outputId])),
    };
    run(buildScenarioRuns(model, config, chosen));
  }

  useEffect(() => {
    if (status === 'complete' && results) {
      onResults?.(results.filter(r => r.result).map(r => ({ run_label: r.label, results: r.result })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const chartData = status === 'complete' && results ? buildOverlayChartData(results, outputId) : [];
  const okResults = results ? results.filter(r => r.result) : [];
  const failedResults = results ? results.filter(r => r.error) : [];

  return React.createElement('div', { style: { padding: t.space.lg } },
    React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: t.space.sm, justifyContent: 'space-between', alignItems: 'center', marginBottom: t.space.md } },
      React.createElement('h3', { style: { margin: 0, fontSize: t.fontSize.lg } }, 'Scenarios'),
      !showForm && React.createElement('button', { onClick: () => setShowForm(true), disabled: overridables.length === 0, style: { ...btnStyle, background: t.navy, color: t.white, border: 'none' } }, '+ New Scenario'),
    ),

    overridables.length === 0 && React.createElement('p', { style: { color: '#888', fontSize: t.fontSize.sm } }, 'No constants or stocks to override. Add a constant to the model first.'),

    showForm && React.createElement(NewScenarioForm, { model, onCreate: handleCreate, onCancel: () => setShowForm(false) }),

    loading
      ? React.createElement('p', { style: { color: '#888', fontSize: t.fontSize.sm } }, 'Loading scenarios…')
      : scenarios.length === 0
        ? React.createElement('p', { style: { color: '#888', fontSize: t.fontSize.sm } }, 'No scenarios yet. Create one to compare against the baseline.')
        : React.createElement('div', { style: { marginBottom: t.space.lg } },
          ...scenarios.map(s => {
            const stale = staleOverrideIds(s, overridables);
            return React.createElement('div', { key: s.id, style: rowStyle },
              React.createElement('input', { type: 'checkbox', checked: !!selected[s.id], onChange: () => setSelected(sel => ({ ...sel, [s.id]: !sel[s.id] })) }),
              React.createElement('div', { style: { flex: 1, minWidth: 0 } },
                React.createElement('div', { style: { fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium } }, s.name),
                React.createElement('div', { style: { fontSize: t.fontSize.xs, color: '#888' } }, `${Object.keys(s.overrides || {}).length} override(s)`),
                stale.length > 0 && React.createElement('div', { style: { fontSize: t.fontSize.xs, color: t.warning } }, `${stale.length} override(s) reference a deleted variable and will be ignored.`),
              ),
              React.createElement('button', { onClick: () => handleDelete(s.id), style: { ...btnStyle, flexShrink: 0 } }, 'Delete'),
            );
          }),
        ),

    scenarios.length > 0 && React.createElement('div', { style: { display: 'flex', gap: t.space.md, alignItems: 'flex-end', marginBottom: t.space.lg, flexWrap: 'wrap' } },
      React.createElement('div', { style: { minWidth: '200px' } },
        React.createElement('span', { style: labelStyle }, 'Output to chart'),
        React.createElement('select', { value: outputId, onChange: e => setOutputId(e.target.value), style: selectStyle },
          ...outputs.map(v => React.createElement('option', { key: v.id, value: v.id }, `${v.name} (${v.kind})`)),
        ),
      ),
      React.createElement('button', {
        onClick: handleRunComparison, disabled: status === 'running' || !outputId,
        style: {
          padding: '9px 20px', background: t.navy, color: t.white, border: 'none', borderRadius: t.radius.md,
          cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
          opacity: status === 'running' ? 0.6 : 1,
        },
      }, status === 'running' ? `Running ${progress.done}/${progress.total}…` : '▶ Run Comparison (incl. baseline)'),
    ),

    status === 'error' && React.createElement('div', {
      role: 'alert', style: { background: '#FDEDEC', border: `1px solid ${t.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: t.danger },
    }, `Comparison run failed: ${error}`),

    status === 'complete' && chartData.length > 0 && React.createElement('div', null,
      React.createElement(ResponsiveContainer, { width: '100%', height: 320 },
        React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
          React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: '#eee' }),
          React.createElement(XAxis, { dataKey: 'time', tick: { fontSize: 11 } }),
          React.createElement(YAxis, { tick: { fontSize: 11 } }),
          React.createElement(Tooltip, { contentStyle: { fontSize: '12px' } }),
          React.createElement(Legend, { wrapperStyle: { fontSize: '12px' } }),
          ...okResults.map((r, i) => React.createElement(Line, {
            key: r.label, type: 'monotone', dataKey: r.label,
            stroke: r.label === BASELINE_LABEL ? '#888' : t.chartColors[i % t.chartColors.length],
            strokeWidth: r.label === BASELINE_LABEL ? 2 : 2,
            strokeDasharray: r.label === BASELINE_LABEL ? '4 3' : undefined,
            dot: false,
          })),
        ),
      ),
      failedResults.length > 0 && React.createElement('p', { style: { color: t.danger, fontSize: t.fontSize.xs, marginTop: t.space.sm } },
        `${failedResults.length} run(s) failed validation: ${failedResults.map(r => r.label).join(', ')}`),
    ),
  );
}
