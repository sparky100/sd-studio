import { useState, useEffect } from 'react';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import { getScenarios, createScenario, updateScenario, deleteScenario } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

const BASELINE_LABEL = 'Baseline';

// listOverridableVariables() returns lowercase semantic kinds ('constant' /
// 'stock-initial') — format them for display here rather than in the engine.
function overrideKindLabel(kind) {
  return kind === 'stock-initial' ? `${NODE_LABELS.stock.singular} (initial)` : NODE_LABELS.constant.singular;
}

function outputCandidates(model) {
  return [
    ...(model.stocks || []).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.stock.singular, unit: v.units ?? v.outputUnits })),
    ...(model.flows || []).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.flow.singular, unit: v.units ?? v.outputUnits })),
    ...(model.auxiliaries || []).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.auxiliary.singular, unit: v.units ?? v.outputUnits })),
  ];
}

// Turns the New Scenario form's `checked`/`values` state into the overrides
// object passed to onCreate. Boolean overridables store a clean 0/1 (no
// string parsing); numeric ones parse `values[id]` as before.
export function buildOverrides(checked, values, overridables) {
  const overrides = {};
  for (const v of overridables) {
    if (!checked[v.id]) continue;
    if (v.isBoolean) {
      overrides[v.id] = values[v.id] ? 1 : 0;
    } else if (values[v.id] !== undefined && values[v.id] !== '') {
      overrides[v.id] = Number(values[v.id]);
    }
  }
  return overrides;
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

const labelStyle = { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs };

function NewScenarioForm({ model, onCreate, onCancel }) {
  const { C: d } = useTheme();
  const selectStyle = { width: '100%', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text, boxSizing: 'border-box' };
  const btnStyle = { padding: '4px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text };
  const overridables = listOverridableVariables(model);
  const [name, setName] = useState('');
  const [checked, setChecked] = useState({});
  const [values, setValues] = useState({});

  function toggle(id, base) {
    setChecked(c => ({ ...c, [id]: !c[id] }));
    if (values[id] === undefined) setValues(v => ({ ...v, [id]: base }));
  }

  function submit() {
    const overrides = buildOverrides(checked, values, overridables);
    if (!name.trim() || Object.keys(overrides).length === 0) return;
    onCreate(name.trim(), overrides);
  }

  return (
    <div style={{ border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg }}>
      <span style={{ ...labelStyle, color: d.textMuted }}>Scenario name</span>
      <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Aggressive expansion" style={{ ...selectStyle, marginBottom: t.space.md }} />
      <span style={{ ...labelStyle, color: d.textMuted }}>Parameter overrides</span>
      <div style={{ marginBottom: t.space.md }}>
        {overridables.map(v => (
          <div key={v.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, padding: '6px 0' }}>
            <input type="checkbox" checked={!!checked[v.id]} onChange={() => toggle(v.id, v.value)} />
            <span style={{ fontSize: t.fontSize.sm, flex: '1 1 140px', minWidth: 0, color: d.text }}>{`${v.name} (${overrideKindLabel(v.kind)})`}</span>
            {v.isBoolean ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: checked[v.id] ? 'pointer' : 'default', opacity: checked[v.id] ? 1 : 0.5, width: '110px', flexShrink: 0 }}>
                <input
                  type="checkbox" disabled={!checked[v.id]}
                  checked={!!(values[v.id] ?? v.value)}
                  onChange={e => setValues(val => ({ ...val, [v.id]: e.target.checked }))}
                />
                <span style={{ fontSize: t.fontSize.sm, color: d.text }}>{(values[v.id] ?? v.value) ? 'ON' : 'OFF'}</span>
              </label>
            ) : (
              <input
                type="number" step="any" disabled={!checked[v.id]}
                value={values[v.id] ?? v.value}
                onChange={e => setValues(val => ({ ...val, [v.id]: e.target.value }))}
                style={{ width: '110px', flexShrink: 0, boxSizing: 'border-box', padding: '7px 8px', minHeight: '34px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm, background: d.inputBg, color: d.text }}
              />
            )}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: t.space.sm }}>
        <button onClick={submit} style={{ ...btnStyle, background: d.accent, color: d.accentText, border: 'none' }}>Save Scenario</button>
        <button onClick={onCancel} style={btnStyle}>Cancel</button>
      </div>
    </div>
  );
}

export default function ScenarioPanel({ model, modelId, userId, onResults }) {
  const { C: d } = useTheme();
  const selectStyle = { width: '100%', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text, boxSizing: 'border-box' };
  const rowStyle = { display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '8px 0', borderBottom: `1px solid ${d.border}` };
  const btnStyle = { padding: '4px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text };

  const [scenarios, setScenarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [outputId, setOutputId] = useState((model.experimentDefaults?.outputVariables || [])[0] || outputCandidates(model)[0]?.id || '');
  const [hiddenKeys, setHiddenKeys] = useState(new Set());
  const { run, status, results, progress, error } = useBatchSimulation();

  const outputs = outputCandidates(model);
  const overridables = listOverridableVariables(model);

  function toggleKey(key) {
    setHiddenKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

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
    setHiddenKeys(new Set());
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

  return (
    <div style={{ padding: t.space.lg, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '900px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm, justifyContent: 'space-between', alignItems: 'center', marginBottom: t.space.md }}>
          <h3 style={{ margin: 0, fontSize: t.fontSize.lg, color: d.text }}>Scenarios</h3>
          {!showForm && (
            <button onClick={() => setShowForm(true)} disabled={overridables.length === 0} style={{ ...btnStyle, background: d.accent, color: d.accentText, border: 'none' }}>+ New Scenario</button>
          )}
        </div>

        {overridables.length === 0 && <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>{`No ${NODE_LABELS.constant.plural.toLowerCase()} or ${NODE_LABELS.stock.plural.toLowerCase()} to override. Add a constant to the model first.`}</p>}

        {showForm && <NewScenarioForm model={model} onCreate={handleCreate} onCancel={() => setShowForm(false)} />}

        {loading ? (
          <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>Loading scenarios…</p>
        ) : scenarios.length === 0 ? (
          <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>No scenarios yet. Create one to compare against the baseline.</p>
        ) : (
          <div style={{ marginBottom: t.space.lg }}>
            {scenarios.map(s => {
              const stale = staleOverrideIds(s, overridables);
              return (
                <div key={s.id} style={rowStyle}>
                  <input type="checkbox" checked={!!selected[s.id]} onChange={() => setSelected(sel => ({ ...sel, [s.id]: !sel[s.id] }))} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.text }}>{s.name}</div>
                    <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{`${Object.keys(s.overrides || {}).length} override(s)`}</div>
                    {stale.length > 0 && <div style={{ fontSize: t.fontSize.xs, color: d.warning }}>{`${stale.length} override(s) reference a deleted variable and will be ignored.`}</div>}
                  </div>
                  <button onClick={() => handleDelete(s.id)} style={{ ...btnStyle, flexShrink: 0 }}>Delete</button>
                </div>
              );
            })}
          </div>
        )}

        {scenarios.length > 0 && (
          <div style={{ display: 'flex', gap: t.space.md, alignItems: 'flex-end', marginBottom: t.space.lg, flexWrap: 'wrap' }}>
            <div style={{ minWidth: '200px' }}>
              <span style={{ ...labelStyle, color: d.textMuted }}>Output to chart</span>
              <select value={outputId} onChange={e => setOutputId(e.target.value)} style={selectStyle}>
                {outputs.map(v => <option key={v.id} value={v.id}>{`${v.name} (${v.kind})`}</option>)}
              </select>
            </div>
            <button
              onClick={handleRunComparison} disabled={status === 'running' || !outputId}
              style={{
                padding: '9px 20px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md,
                cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
                opacity: status === 'running' ? 0.6 : 1,
              }}
            >{status === 'running' ? `Running ${progress.done}/${progress.total}…` : '▶ Run Comparison (incl. baseline)'}</button>
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            style={{ background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.danger }}
          >{`Comparison run failed: ${error}`}</div>
        )}

        {status === 'complete' && chartData.length > 0 && (
          <div>
            <ResultsChart
              mode="overlay"
              data={chartData}
              series={okResults.map(r => ({
                key: r.label, label: r.label,
                unit: outputs.find(o => o.id === outputId)?.unit,
                color: r.label === BASELINE_LABEL ? d.textMuted : undefined,
                strokeDasharray: r.label === BASELINE_LABEL ? '4 3' : undefined,
              }))}
              hiddenKeys={hiddenKeys}
              onToggleKey={toggleKey}
              xLabel={model?.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless' ? `Time (${model.experimentDefaults.timeUnit})` : undefined}
              exportFilename="scenario_comparison.png"
            />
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
