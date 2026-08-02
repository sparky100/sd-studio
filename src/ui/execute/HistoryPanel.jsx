import { useState, useEffect } from 'react';
import { getRuns, getRun, deleteRun } from '../../db/models.js';
import { useSimulation } from './useSimulation.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import SeriesSelectList from '../shared/charts/SeriesSelectList.jsx';
import ResultsPerVariableGrid from './ResultsPerVariableGrid.jsx';
import ResultsTable from './ResultsTable.jsx';
import ResultsFlowReplay from './ResultsFlowReplay.jsx';
import { computeDefaultHiddenKeys } from './resultsSeries.js';
import { buildRow } from './chartRow.js';
import { isCalendarModeEnabled } from '../../engine/calendarTime.js';

// Same four views the live Run tab offers (ExecutePanel's VIEW_OPTIONS) — a
// saved run has everything those views need (a full model_snapshot plus the
// recorded result), so there's no reason browsing history should be stuck
// on the overlay chart alone.
const VIEW_OPTIONS = ['Overlay', 'Per variable', 'Table', 'Flow'];

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 24) return `${h}h ago`;
  return new Date(dateStr).toLocaleDateString();
}

function compareTimeSeries(a, b) {
  for (const id of Object.keys(a.timeSeries || {})) {
    const va = a.timeSeries[id] || [];
    const vb = (b.timeSeries || {})[id] || [];
    if (va.length !== vb.length) return false;
    for (let i = 0; i < va.length; i++) { if (Math.round(va[i] * 10) !== Math.round(vb[i] * 10)) return false; }
  }
  return true;
}

function buildChartData(result, experimentDefaults) {
  if (!result?.timeAxis) return [];
  return result.timeAxis.map((time, i) => {
    const row = buildRow(time, experimentDefaults);
    for (const [id, vals] of Object.entries(result.timeSeries)) row[id] = vals[i] ?? null;
    return row;
  });
}

function badge(label, color) {
  return <span style={{ fontSize: '10px', fontWeight: 600, color, border: `1px solid ${color}44`, borderRadius: 3, padding: '1px 6px', marginRight: '4px' }}>{label}</span>;
}

export default function HistoryPanel({ modelId, model }) {
  const { C: d } = useTheme();
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRun, setSelectedRun] = useState(null);
  const [reproduceResult, setReproduceResult] = useState(null);
  const [reproduceTarget, setReproduceTarget] = useState(null);
  const { run: runReproduce, cancel: cancelReproduce, status: reproStatus, result: reproEngineResult, error: reproEngineError } = useSimulation();
  const reproducing = reproStatus === 'running';
  const [showModelDiff, setShowModelDiff] = useState(false);
  const [filter, setFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [hiddenKeys, setHiddenKeys] = useState(new Set());
  const [showSeriesPanel, setShowSeriesPanel] = useState(false);
  const [view, setView] = useState('Overlay');
  const [scrubIndex, setScrubIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showSparklines, setShowSparklines] = useState(false);

  function toggleSeriesKey(key) {
    setHiddenKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  useEffect(() => {
    setLoading(true);
    getRuns(modelId).then(({ data }) => { setRuns(data || []); setLoading(false); });
  }, [modelId]);

  const filtered = filter
    ? runs.filter(r => {
        const q = filter.toLowerCase();
        return (r.run_label || '').toLowerCase().includes(q)
          || String(r.base_seed || '').includes(q)
          || (r.experiment_config?.integrationMethod || '').toLowerCase().includes(q);
      })
    : runs;

  async function viewRun(runId) {
    cancelReproduce();
    const { data } = await getRun(runId);
    setSelectedRun(data);
    setReproduceResult(null);
    setReproduceTarget(null);
    setShowSeriesPanel(false);
    setView('Overlay');
    setScrubIndex(0);
    setPlaying(false);
    // Same curation as the Run tab's Overlay chart (ResultsOverlayChart.jsx)
    // — a saved run records every stock/flow/auxiliary unconditionally, but
    // the snapshot's own experimentDefaults.outputVariables is what the
    // model author considered worth looking at by default. Falls back to
    // "everything visible" for older runs whose snapshot predates this list.
    const outputIds = data?.results ? Object.keys(data.results.timeSeries || {}) : [];
    const outputVariables = data?.model_snapshot?.experimentDefaults?.outputVariables;
    setHiddenKeys(computeDefaultHiddenKeys(outputIds.map(id => ({ key: id, id })), outputVariables));
  }

  function reproduceRun(run) {
    setReproduceResult(null);
    setReproduceTarget(run);
    runReproduce(run.model_snapshot, { ...run.experiment_config, seed: run.base_seed });
  }

  // Reproduction runs off the main thread via the shared simulation worker
  // (useSimulation) instead of calling buildModel().run() synchronously here,
  // which would block the UI thread on large models.
  useEffect(() => {
    if (!reproduceTarget) return;
    if (reproStatus === 'complete' && reproEngineResult) {
      const identical = compareTimeSeries(reproEngineResult, reproduceTarget.results);
      setReproduceResult({
        ok: identical,
        storedVersion: reproduceTarget.engine_version,
        currentVersion: import.meta.env?.VITE_ENGINE_VERSION || '0.1.0',
      });
    } else if (reproStatus === 'error') {
      setReproduceResult({ ok: false, error: reproEngineError });
    }
  }, [reproStatus, reproEngineResult, reproEngineError, reproduceTarget]);

  function toggleSelect(id) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(r => r.id)));
    }
  }

  async function deleteSelected() {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Delete ${selectedIds.size} run record(s)? This cannot be undone.`)) return;
    for (const id of selectedIds) await deleteRun(id);
    setRuns(prev => prev.filter(r => !selectedIds.has(r.id)));
    setSelectedIds(new Set());
  }

  if (loading) return <div style={{ padding: t.space.lg, color: d.textMuted }}>Loading run history…</div>;

  if (selectedRun) {
    const cfg = selectedRun.experiment_config || {};
    const chartData = buildChartData(selectedRun.results, cfg);
    const outputIds = selectedRun.results ? Object.keys(selectedRun.results.timeSeries || {}) : [];
    const hasSnapshot = !!selectedRun.model_snapshot;
    const allVars = [
      ...((selectedRun.model_snapshot?.stocks) || []),
      ...((selectedRun.model_snapshot?.flows) || []),
      ...((selectedRun.model_snapshot?.auxiliaries) || []),
    ];
    const getName = id => allVars.find(v => v.id === id)?.name || id;
    const getUnit = id => { const v = allVars.find(v => v.id === id); return v?.units ?? v?.outputUnits; };
    const seriesForChart = outputIds.map(id => ({ key: id, id, label: getName(id), unit: getUnit(id) }));

    let modelDiff = null;
    if (showModelDiff) {
      const snap = selectedRun.model_snapshot;
      if (!snap) {
        modelDiff = <p style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No snapshot data available.</p>;
      } else {
        const cur = {
          stocks: (model.stocks || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          flows: (model.flows || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          auxiliaries: (model.auxiliaries || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          constants: (model.constants || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          tableFunctions: (model.tableFunctions || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
        };
        const sLists = { stocks: snap.stocks || [], flows: snap.flows || [], auxiliaries: snap.auxiliaries || [], constants: snap.constants || [], tableFunctions: snap.tableFunctions || [] };
        const added = [], removed = [], changed = [];
        for (const [type, list] of Object.entries(sLists)) {
          for (const v of list) {
            const curV = cur[type][v.id];
            if (!curV) removed.push({ type, name: v.name, id: v.id });
            else {
              const snapStr = JSON.stringify({ initialEquation: v.initialEquation, equation: v.equation, value: v.value });
              const curStr = JSON.stringify({ initialEquation: curV.initialEquation, equation: curV.equation, value: curV.value });
              if (snapStr !== curStr) changed.push({ type, name: v.name, id: v.id, was: v, now: curV });
            }
          }
        }
        for (const [type, list] of Object.entries(sLists)) {
          for (const v of Object.values(cur[type] || {})) {
            if (!list.find(x => x.id === v.id)) added.push({ type, name: v.name, id: v.id, value: v });
          }
        }
        modelDiff = (
          <div style={{ marginTop: t.space.sm, padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.xs, display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
            {added.length > 0 && (
              <div>
                <div style={{ fontWeight: t.fontWeight.semibold, color: d.success, marginBottom: '4px' }}>{`Added (${added.length})`}</div>
                {added.map(v => <div key={v.id}>{badge('NEW', d.success)}{`${v.type.slice(0, -1)}: ${v.name}`}</div>)}
              </div>
            )}
            {removed.length > 0 && (
              <div>
                <div style={{ fontWeight: t.fontWeight.semibold, color: d.danger, marginBottom: '4px' }}>{`Removed (${removed.length})`}</div>
                {removed.map(v => <div key={v.id}>{badge('DEL', d.danger)}{`${v.type.slice(0, -1)}: ${v.name}`}</div>)}
              </div>
            )}
            {changed.length > 0 && (
              <div>
                <div style={{ fontWeight: t.fontWeight.semibold, color: d.warning, marginBottom: '4px' }}>{`Changed (${changed.length})`}</div>
                {changed.map(v => (
                  <div key={v.id}>
                    {badge('CHG', d.warning)}{`${v.type.slice(0, -1)}: ${v.name}`}
                    <span style={{ color: d.danger, marginLeft: '4px' }}>{`${v.was.initialEquation ?? v.was.equation ?? v.was.value ?? '?'}`}</span>
                    {' → '}
                    <span style={{ color: d.success }}>{`${v.now.initialEquation ?? v.now.equation ?? v.now.value ?? '?'}`}</span>
                  </div>
                ))}
              </div>
            )}
            {added.length === 0 && removed.length === 0 && changed.length === 0 && (
              <div style={{ color: d.textMuted }}>No changes — current model matches the snapshot used for this run.</div>
            )}
          </div>
        );
      }
    }

    return (
      <div style={{ padding: t.space.lg, maxWidth: '900px', margin: '0 auto' }}>
        <button onClick={() => { cancelReproduce(); setSelectedRun(null); setReproduceResult(null); setReproduceTarget(null); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.accent, fontSize: t.fontSize.sm, marginBottom: t.space.lg }}>← Back to history</button>
        <h3 style={{ margin: '0 0 8px', color: d.text }}>{selectedRun.run_label || 'Run'}</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.sm, marginBottom: t.space.md, fontSize: t.fontSize.xs }}>
          <span><strong style={{ color: d.textMuted }}>Method: </strong>{`${(cfg.integrationMethod || 'rk4').toUpperCase()}`}</span>
          <span><strong style={{ color: d.textMuted }}>DT: </strong>{String(cfg.dt ?? '—')}</span>
          <span><strong style={{ color: d.textMuted }}>Stop time: </strong>{String(cfg.stopTime ?? '—')}</span>
          <span><strong style={{ color: d.textMuted }}>Seed: </strong>{String(selectedRun.base_seed ?? '—')}</span>
          <span><strong style={{ color: d.textMuted }}>Warmup: </strong>{String(cfg.warmupPeriod ?? '0')}</span>
          <span><strong style={{ color: d.textMuted }}>Stochastic: </strong>{cfg.stochasticTerms ? 'Yes' : 'No'}</span>
          <span><strong style={{ color: d.textMuted }}>Engine: </strong>{`v${selectedRun.engine_version}`}</span>
          {selectedRun.model_version_label && <span><strong style={{ color: d.textMuted }}>Model version: </strong>{selectedRun.model_version_label}</span>}
        </div>
        <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.md }}>{`Run at: ${new Date(selectedRun.run_at).toLocaleString()}`}</p>

        {/* Same four views the live Run tab offers — Per variable and Flow
            need the run's full model_snapshot (to lay out the diagram /
            know each series' kind), so they're only offered when one was
            saved with this run; older runs predating snapshots still get
            Overlay + Table. */}
        <div style={{ display: 'flex', gap: t.space.md, marginBottom: t.space.md, borderBottom: `1px solid ${d.border}` }}>
          {(hasSnapshot ? VIEW_OPTIONS : ['Overlay', 'Table']).map(v => (
            <button
              key={v}
              onClick={() => setView(v)}
              style={{
                padding: '6px 2px', background: 'none', border: 'none', borderBottom: `2px solid ${view === v ? d.accent : 'transparent'}`,
                color: view === v ? d.accent : d.textMuted, fontSize: t.fontSize.sm,
                fontWeight: view === v ? t.fontWeight.semibold : t.fontWeight.normal, cursor: 'pointer',
              }}
            >{v}</button>
          ))}
        </div>

        {(view === 'Overlay' || view === 'Per variable' || view === 'Table') && outputIds.length > 0 && (
          <button
            onClick={() => setShowSeriesPanel(s => !s)}
            style={{ marginBottom: t.space.sm, padding: '5px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
          >{`📊 Series${showSeriesPanel ? ' ▴' : ' ▾'}`}</button>
        )}
        {(view === 'Overlay' || view === 'Per variable' || view === 'Table') && showSeriesPanel && (
          <SeriesSelectList series={seriesForChart} hiddenKeys={hiddenKeys} onChange={setHiddenKeys} />
        )}

        {view === 'Flow' ? (
          <ResultsFlowReplay
            model={selectedRun.model_snapshot} displayResult={selectedRun.results}
            scrubIndex={scrubIndex} onScrubIndexChange={setScrubIndex}
            playing={playing} onPlayingChange={setPlaying}
            showSparklines={showSparklines} onShowSparklinesChange={setShowSparklines}
          />
        ) : view === 'Table' ? (
          <ResultsTable result={selectedRun.results} model={selectedRun.model_snapshot || model} hiddenKeys={hiddenKeys} />
        ) : view === 'Per variable' ? (
          <ResultsPerVariableGrid model={selectedRun.model_snapshot} seriesList={seriesForChart} chartData={chartData} hiddenKeys={hiddenKeys} />
        ) : (
          chartData.length > 0 && (
            <ResultsChart
              mode="overlay"
              data={chartData}
              // Recharts builds its legend from this array itself, not from
              // hiddenKeys (see ResultsOverlayChart.jsx's own comment) — so
              // filtering here, not just passing hiddenKeys through, is what
              // actually keeps the legend down to the curated default set.
              series={seriesForChart.filter(s => !hiddenKeys.has(s.key))}
              height={280}
              hiddenKeys={hiddenKeys}
              onToggleKey={toggleSeriesKey}
              xLabel={isCalendarModeEnabled(cfg) ? 'Date' : (cfg?.timeUnit && cfg.timeUnit !== 'unitless' ? `Time (${cfg.timeUnit})` : undefined)}
              dateMode={isCalendarModeEnabled(cfg)}
              exportFilename={`${(selectedRun.run_label || 'run').replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.png`}
            />
          )
        )}

        {view !== 'Flow' && (
          <>
            <div style={{ marginTop: t.space.md, fontSize: t.fontSize.xs, color: d.textMuted }}>
              {`${outputIds.length} variable${outputIds.length === 1 ? '' : 's'} recorded`}
              {(view === 'Overlay' || view === 'Per variable' || view === 'Table') && outputIds.length > 0 ? ' — see 📊 Series above for the full list.' : ''}
            </div>
            <div style={{ marginTop: t.space.xs, fontSize: t.fontSize.xs, color: d.textMuted }}>
              {`${selectedRun.results?.timeAxis?.length || 0} steps recorded`}
            </div>
          </>
        )}

        <button
          onClick={() => setShowModelDiff(s => !s)}
          style={{ marginTop: t.space.md, padding: '7px 14px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.accent }}
        >{showModelDiff ? 'Hide model changes' : 'Show model changes'}</button>
        {modelDiff}

        <button
          onClick={() => reproduceRun(selectedRun)} disabled={reproducing}
          style={{ marginTop: t.space.lg, padding: '7px 16px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.sm, color: d.text }}
        >{reproducing ? 'Reproducing…' : 'Reproduce Run'}</button>

        {reproduceResult && (
          <div
            style={{
              marginTop: t.space.md, padding: t.space.md, borderRadius: t.radius.md,
              background: reproduceResult.ok ? d.success + '18' : d.danger + '18',
              border: `1px solid ${reproduceResult.ok ? d.success : d.danger}`,
              fontSize: t.fontSize.sm, color: reproduceResult.ok ? d.success : d.danger,
            }}
          >
            {reproduceResult.ok
              ? '✓ Reproduce confirmed — results are bit-identical.'
              : reproduceResult.error
                ? `✗ Error during reproduction: ${reproduceResult.error}`
                : `✗ Reproduce failed — results differ. Stored: v${reproduceResult.storedVersion}, Current: v${reproduceResult.currentVersion}`}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ padding: `${t.space.lg} 48px` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.md }}>
        <h3 style={{ margin: 0, fontSize: t.fontSize.lg, color: d.text }}>{`Run History (${runs.length})`}</h3>
        {selectedIds.size > 0 && (
          <button
            onClick={deleteSelected}
            style={{ padding: '7px 14px', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, background: d.danger + '14', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.danger, fontWeight: t.fontWeight.semibold }}
          >{`Delete ${selectedIds.size} selected`}</button>
        )}
      </div>
      {runs.length > 1 && (
        <div style={{ display: 'flex', gap: t.space.sm, marginBottom: t.space.md }}>
          <input
            type="text" value={filter} placeholder="Filter by label, seed, method…"
            onChange={e => setFilter(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' }}
          />
        </div>
      )}
      {runs.length === 0 ? (
        <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>No runs yet. Run the model to see results here.</p>
      ) : (
        <div>
          {filtered.length === 0 && <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>No runs match the filter.</p>}
          <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '8px 0', borderBottom: `1px solid ${d.border}`, fontSize: t.fontSize.xs, color: d.textMuted }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
              <input type="checkbox" checked={filtered.length > 0 && selectedIds.size === filtered.length} onChange={toggleSelectAll} />
              Select all
            </label>
          </div>
          {filtered.map(run => {
            const cfg = run.experiment_config || {};
            return (
              <div key={run.id} style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${d.border}22` }}>
                <input type="checkbox" checked={selectedIds.has(run.id)} onChange={() => toggleSelect(run.id)} />
                <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                  <div style={{ fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{run.run_label || 'Untitled run'}</div>
                  <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
                    {`${(cfg.integrationMethod || 'rk4').toUpperCase()} · DT=${cfg.dt} · Seed: ${run.base_seed} · ${relativeTime(run.run_at)}`}
                  </div>
                </div>
                <button
                  onClick={() => viewRun(run.id)}
                  style={{ padding: '6px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.accent }}
                >View</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
