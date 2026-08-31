import { useState, useEffect, useMemo } from 'react';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import { getScenarios, createScenario, updateScenario, deleteScenario } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsPerVariableGrid from './ResultsPerVariableGrid.jsx';
import { MAX_COMPARISON_RUNS } from './RunComparisonPicker.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { expandSeries, buildChartData, computeDefaultHiddenKeys, mergeComparisonData } from './resultsSeries.js';
import { useTimeAxisMode } from '../shared/charts/useTimeAxisMode.js';
import TimeAxisToggle from '../shared/charts/TimeAxisToggle.jsx';

const BASELINE_LABEL = 'Baseline';

// listOverridableVariables() returns lowercase semantic kinds ('constant' /
// 'stock-initial') — format them for display here rather than in the engine.
function overrideKindLabel(kind) {
  return kind === 'stock-initial' ? `${NODE_LABELS.stock.singular} (initial)` : NODE_LABELS.constant.singular;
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

// A: multi-variable comparison — replaces the old single-`outputId` overlay
// chart. `results` is useBatchSimulation's own [{label, result, error}],
// order-preserving 1:1 with buildScenarioRuns' runs array (results[0] is
// always Baseline). `ranScenarios` is a snapshot of {id, name} for the
// scenarios actually part of THIS run, captured at handleRunComparison
// time — the live `scenarios`/`selected` state can keep changing while a
// run is in flight or after it completes, so results[i+1] must be paired
// against what was true when the run started, not the current selection.
export function buildComparisonRuns(results, ranScenarios, seriesList, experimentDefaults) {
  if (!results) return [];
  const out = [];
  for (let i = 0; i < ranScenarios.length; i++) {
    const r = results[i + 1];
    if (!r || !r.result) continue;
    out.push({ id: ranScenarios[i].id, label: ranScenarios[i].name, chartData: buildChartData(r.result, seriesList, experimentDefaults) });
  }
  return out;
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
    const overrides = {};
    for (const id of Object.keys(checked)) {
      if (checked[id] && values[id] !== undefined && values[id] !== '') overrides[id] = Number(values[id]);
    }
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
            {/* v.description (when present) rides straight through
                listOverridableVariables now — same field FormsEditor's
                "Description (optional)" textarea writes, just surfaced
                here as a hover tooltip on the existing label rather than a
                new UI element, matching this list's dense checklist chrome. */}
            <span title={v.description} style={{ fontSize: t.fontSize.sm, flex: '1 1 140px', minWidth: 0, color: d.text }}>{`${v.name} (${overrideKindLabel(v.kind)})`}</span>
            <input
              type="number" step="any" disabled={!checked[v.id]}
              value={values[v.id] ?? v.value}
              onChange={e => setValues(val => ({ ...val, [v.id]: e.target.value }))}
              style={{ width: '110px', flexShrink: 0, boxSizing: 'border-box', padding: '7px 8px', minHeight: '34px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm, background: d.inputBg, color: d.text }}
            />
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

export default function ScenarioPanel({ model, modelId, userId, onResults, onOpenRunHistory }) {
  const { C: d } = useTheme();
  const rowStyle = { display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '8px 0', borderBottom: `1px solid ${d.border}` };
  const btnStyle = { padding: '4px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text };

  const [scenarios, setScenarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState({});
  const [showForm, setShowForm] = useState(false);
  // A: snapshot of {id, name} for the scenarios actually included in the
  // LAST run — see buildComparisonRuns' own comment for why this can't just
  // be derived from the live `selected` state.
  const [ranScenarios, setRanScenarios] = useState([]);
  const { run, status, results, progress, error } = useBatchSimulation();

  // Axis toggle for the comparison chart — dates only when the model's Start
  // Date + Time unit can actually produce them.
  const { dateMode, canToggle: canToggleTimeAxis, setShowDates: setTimeAxisDates } = useTimeAxisMode(model.experimentDefaults);

  const overridables = listOverridableVariables(model);
  const selectedCount = Object.values(selected).filter(Boolean).length;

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
    const ed = model.experimentDefaults || {};
    const config = {
      stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
      integrationMethod: ed.integrationMethod || 'rk4',
      warmupPeriod: ed.warmupPeriod || 0, seed: ed.seed ?? 42,
      stochasticTerms: !!ed.stochasticTerms,
      // No outputVariables union needed — the engine records every
      // stock/flow/auxiliary unconditionally regardless of this field; only
      // UI-side default-hidden logic (computeDefaultHiddenKeys, below)
      // reads it, and this comparison now charts every variable anyway.
    };
    setRanScenarios(chosen.map(s => ({ id: s.id, name: s.name })));
    run(buildScenarioRuns(model, config, chosen));
  }

  useEffect(() => {
    if (status === 'complete' && results) {
      onResults?.(results.filter(r => r.result).map(r => ({ run_label: r.label, results: r.result })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const baselineEntry = results?.find(r => r.label === BASELINE_LABEL);
  const seriesList = useMemo(() => expandSeries(baselineEntry?.result, model), [baselineEntry, model]);
  const hiddenKeys = useMemo(
    () => computeDefaultHiddenKeys(seriesList, model.experimentDefaults?.outputVariables),
    [seriesList, model.experimentDefaults?.outputVariables],
  );
  const baseChartData = useMemo(
    () => buildChartData(baselineEntry?.result, seriesList, model.experimentDefaults),
    [baselineEntry, seriesList, model.experimentDefaults],
  );
  const comparisonRuns = useMemo(
    () => buildComparisonRuns(results, ranScenarios, seriesList, model.experimentDefaults),
    [results, ranScenarios, seriesList, model.experimentDefaults],
  );
  const gridChartData = useMemo(() => mergeComparisonData(baseChartData, comparisonRuns), [baseChartData, comparisonRuns]);
  const failedResults = results ? results.filter(r => r.error) : [];

  return (
    <div style={{ padding: t.space.lg, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '900px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm, justifyContent: 'space-between', alignItems: 'center', marginBottom: t.space.xs }}>
          <h3 style={{ margin: 0, fontSize: t.fontSize.lg, color: d.text }}>Scenarios</h3>
          {!showForm && (
            <button onClick={() => setShowForm(true)} disabled={overridables.length === 0} style={{ ...btnStyle, background: d.accent, color: d.accentText, border: 'none' }}>+ New Scenario</button>
          )}
        </div>
        {/* B1: always visible (not just the empty state below) — the
            "muddled, what does this give me over changing parameters"
            feedback persisted even after scenarios existed, so this needs
            to be here regardless of scenario count. */}
        <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, margin: `0 0 ${t.space.md} 0` }}>
          A saved, named set of overrides you can re-run and compare side by side — unlike the Live Parameter Sliders (a quick, one-at-a-time preview) or editing the model directly (a permanent change).
        </p>

        {overridables.length === 0 && <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>{`No ${NODE_LABELS.constant.plural.toLowerCase()} or ${NODE_LABELS.stock.plural.toLowerCase()} to override. Add a constant to the model first.`}</p>}

        {showForm && <NewScenarioForm model={model} onCreate={handleCreate} onCancel={() => setShowForm(false)} />}

        {loading ? (
          <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>Loading scenarios…</p>
        ) : scenarios.length === 0 ? (
          <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>No scenarios yet. Create one to compare against the baseline.</p>
        ) : (
          <div style={{ marginBottom: t.space.sm }}>
            {scenarios.map(s => {
              const stale = staleOverrideIds(s, overridables);
              const checked = !!selected[s.id];
              // A: cap simultaneous scenario selection at MAX_COMPARISON_RUNS
              // (same constant RunComparisonPicker already enforces) —
              // comparisonLineStyle only has that many visual tiers, so a
              // 4th+ simultaneous scenario would silently collide with an
              // existing one's dash/opacity on every tile.
              const disabled = !checked && selectedCount >= MAX_COMPARISON_RUNS;
              return (
                <div key={s.id} style={rowStyle}>
                  <input
                    type="checkbox" checked={checked} disabled={disabled} aria-label={s.name}
                    onChange={() => setSelected(sel => ({ ...sel, [s.id]: !sel[s.id] }))}
                  />
                  <div style={{ flex: 1, minWidth: 0, opacity: disabled ? 0.5 : 1 }}>
                    <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.text }}>{s.name}</div>
                    <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{`${Object.keys(s.overrides || {}).length} override(s)`}</div>
                    {stale.length > 0 && <div style={{ fontSize: t.fontSize.xs, color: d.warning }}>{`${stale.length} override(s) reference a deleted variable and will be ignored.`}</div>}
                  </div>
                  <button onClick={() => handleDelete(s.id)} style={{ ...btnStyle, flexShrink: 0 }}>Delete</button>
                </div>
              );
            })}
            {selectedCount >= MAX_COMPARISON_RUNS && (
              <div style={{ fontSize: '10px', color: d.textMuted, marginTop: '4px' }}>{`Up to ${MAX_COMPARISON_RUNS} scenarios at a time (plus baseline).`}</div>
            )}
          </div>
        )}

        {scenarios.length > 0 && (
          <div style={{ display: 'flex', gap: t.space.md, alignItems: 'center', marginBottom: t.space.lg, flexWrap: 'wrap' }}>
            <button
              onClick={handleRunComparison} disabled={status === 'running'}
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

        {status === 'complete' && gridChartData.length > 0 && (
          <div>
            {canToggleTimeAxis && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: t.space.sm }}>
                <TimeAxisToggle dateMode={dateMode} onChange={setTimeAxisDates} />
              </div>
            )}
            <ResultsPerVariableGrid
              model={model} seriesList={seriesList} chartData={gridChartData} hiddenKeys={hiddenKeys}
              comparisonRuns={comparisonRuns} dateMode={dateMode}
            />
            {failedResults.length > 0 && (
              <p style={{ color: d.danger, fontSize: t.fontSize.xs, marginTop: t.space.sm }}>
                {`${failedResults.length} run(s) failed validation: ${failedResults.map(r => r.label).join(', ')}`}
              </p>
            )}
            {/* Cross-link to the app's other comparison surface — scenario
                results here are ephemeral (never written to sd_runs), so
                this can't deep-link them; it just points at where SAVED
                runs are compared, for anyone who arrived here wanting
                that instead. */}
            {onOpenRunHistory && (
              <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm }}>
                Comparing saved runs instead?{' '}
                <button
                  onClick={onOpenRunHistory}
                  style={{ background: 'none', border: 'none', padding: 0, color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, textDecoration: 'underline' }}
                >Open Run History →</button>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
