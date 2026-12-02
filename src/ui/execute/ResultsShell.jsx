import { useState, useEffect, useCallback, useMemo } from 'react';
import { getRuns, getRun } from '../../db/models.js';
import { useRunComparison } from './useRunComparison.js';
import { expandSeries, buildAggregateSeries, buildChartData } from './resultsSeries.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsSummaryPanel from './ResultsSummaryPanel.jsx';
import HistoryPanel from './HistoryPanel.jsx';

const SUB_TABS = [
  { key: 'summary', label: 'Summary' },
  { key: 'history', label: 'History' },
];

function SubTab({ label, active, onClick, d }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '10px 16px', minHeight: '40px', boxSizing: 'border-box', border: 'none', background: 'none', cursor: 'pointer',
        fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
        color: active ? d.accent : d.textMuted,
        borderBottom: active ? `2px solid ${d.accent}` : '2px solid transparent',
        marginBottom: '-1px', whiteSpace: 'nowrap', flexShrink: 0,
      }}
    >{label}</button>
  );
}

export default function ResultsShell({ modelId, model, userId, zenMode, onZenModeChange, runComparison }) {
  const { C: d } = useTheme();
  const [tab, setTab] = useState('summary');
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [selectedRun, setSelectedRun] = useState(null);
  const [loading, setLoading] = useState(true);
  // 4A (FN-25, widened): the saved-run comparison set, shared with the Run
  // tab — ModelDetail instantiates useRunComparison once and threads it
  // into both this shell and ExecuteShell/ExecutePanel, so picking runs in
  // either place shows the same "Comparing N runs" everywhere and the
  // selection survives top-level tab switches (this shell unmounts on
  // switch). The local instance is a standalone fallback for direct mounts
  // (tests); the hook must be called unconditionally either way. This
  // shell's own rule stays: the run currently open in Summary is never in
  // the set (comparing a run against itself is meaningless) — enforced by
  // the guard in toggleComparisonRun and the eviction in handleSelectRun.
  const localRunComparison = useRunComparison();
  const { ids: comparisonRunIds, cache: comparisonRunCache, toggle: sharedToggle, evict: evictComparisonRun, patch: patchComparisonRun } = runComparison ?? localRunComparison;

  const loadRuns = useCallback(async () => {
    setLoading(true);
    const { data } = await getRuns(modelId);
    const rows = data || [];
    setRuns(rows);
    setLoading(false);
    return rows;
  }, [modelId]);

  useEffect(() => {
    loadRuns().then(rows => {
      if (rows.length > 0 && !selectedRunId) {
        setSelectedRunId(rows[0].id);
      }
    });
  }, [loadRuns, selectedRunId]);

  useEffect(() => {
    if (!selectedRunId) {
      setSelectedRun(null);
      return;
    }
    let cancelled = false;
    getRun(selectedRunId).then(({ data }) => {
      if (!cancelled) setSelectedRun(data);
    });
    return () => { cancelled = true; };
  }, [selectedRunId]);

  function handleSelectRun(runId) {
    setSelectedRunId(runId);
    setTab('summary');
    // Comparing a run against itself is meaningless — if it was already in
    // the comparison set, drop it now that it's the primary.
    evictComparisonRun(runId);
  }

  // Thin wrapper over the shared toggle: this shell's self-comparison
  // guard is its own rule (the Run tab has no "primary run" concept), so
  // it stays here rather than in the shared hook.
  function toggleComparisonRun(runId) {
    if (runId === selectedRunId) return; // comparing a run against itself is meaningless
    sharedToggle(runId);
  }

  const comparisons = useMemo(() => {
    const out = [];
    for (const id of comparisonRunIds) {
      const run = comparisonRunCache.get(id);
      if (!run || !run.results) continue;
      const runModel = run.model_snapshot || model;
      const series = expandSeries(run.results, runModel);
      // Carry the consolidated segment series too, so the Data table and
      // charts can show "All segments" for a compared run.
      const allSeries = [...series, ...buildAggregateSeries(run.results, runModel)];
      out.push({
        id, label: run.run_label || 'Untitled run', series: allSeries, chartData: buildChartData(run.results, allSeries, run.experiment_config),
        // Everything below is only read by ResultsTable.jsx's JSON/Markdown
        // export (buildRunAnalysisJson/Markdown, runAnalysisExport.js) —
        // every other consumer of `comparisons` still only reads
        // id/label/series/chartData.
        runAt: run.run_at, seed: run.base_seed, config: run.experiment_config, model: runModel, result: run.results,
      });
    }
    return out;
  }, [comparisonRunIds, comparisonRunCache, model]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {!zenMode && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.md, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, paddingLeft: t.space.lg, flexShrink: 0, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex' }}>
            {SUB_TABS.map(tb => (
              <SubTab key={tb.key} label={tb.label} active={tab === tb.key} onClick={() => setTab(tb.key)} d={d} />
            ))}
          </div>
          {tab === 'summary' && runs.length > 0 && (
            // minWidth: 0 lets this wrapper shrink below the select's intrinsic
            // width (set by its longest option label), so on narrow screens the
            // select fits the row instead of running off the viewport.
            <div style={{ paddingRight: t.space.lg, paddingTop: t.space.sm, paddingBottom: t.space.sm, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
              <select
                value={selectedRunId || ''}
                onChange={e => handleSelectRun(e.target.value)}
                style={{ padding: '6px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, color: d.text, fontSize: t.fontSize.base, minWidth: 'min(220px, 100%)', maxWidth: '100%', boxSizing: 'border-box' }}
              >
                {runs.map(r => (
                  <option key={r.id} value={r.id}>{r.run_label || 'Untitled run'} · {new Date(r.run_at).toLocaleString()}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
      {/* overflowY: 'summary' clips instead of scrolling here so
          ResultsSummaryPanel's own root can be the scroll owner instead
          (mirrors ExecuteShell.jsx's identical fix for the Run tab's Flow
          view) -- its Flow view needs a real bounded, non-scrolling
          ancestor for its canvas to fill via flex. 'history' (a run list)
          keeps scrolling unconditionally, exactly as before. */}
      <div style={{ flex: 1, overflowY: tab === 'summary' ? 'hidden' : 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch', minHeight: 0, background: d.bg }}>
        {tab === 'summary' && (
          <ResultsSummaryPanel
            model={model} run={selectedRun} zenMode={zenMode} onZenModeChange={onZenModeChange}
            comparisons={comparisons} allRuns={runs} comparisonIds={comparisonRunIds} onToggleComparison={toggleComparisonRun}
          />
        )}
        {tab === 'history' && (
          <HistoryPanel
            modelId={modelId} model={model} onSelectRun={handleSelectRun}
            comparisonIds={comparisonRunIds} onToggleCompare={toggleComparisonRun} viewingRunId={selectedRunId}
            onRunPatched={patchComparisonRun}
          />
        )}
      </div>
    </div>
  );
}
