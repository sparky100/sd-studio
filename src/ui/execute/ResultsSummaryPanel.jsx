import { useState, useEffect, useMemo } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import SeriesSelectList from '../shared/charts/SeriesSelectList.jsx';
import ResultsTable from './ResultsTable.jsx';
import ResultsPerVariableGrid from './ResultsPerVariableGrid.jsx';
import ResultsFlowReplay from './ResultsFlowReplay.jsx';
import ResultsMetricCards from './ResultsMetricCards.jsx';
import ResultsSection from './ResultsSection.jsx';
import ResultsChartCard from './ResultsChartCard.jsx';
import { expandSeries, buildChartData, computeDefaultHiddenKeys } from './resultsSeries.js';
import { evaluateGoals } from './GoalsPanel.jsx';
import { isCalendarModeEnabled } from '../../engine/calendarTime.js';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';

const VIEW_OPTIONS = ['Overlay', 'Per variable', 'Table', 'Flow'];

function formatNumber(v) {
  return formatDisplayNumber(v, { exponentialAbove: 100000 });
}

export default function ResultsSummaryPanel({ model, run }) {
  const { C: d } = useTheme();
  const [view, setView] = useState('Overlay');
  const [hiddenKeys, setHiddenKeys] = useState(new Set());
  const [showSeriesPanel, setShowSeriesPanel] = useState(false);
  const [showModelDiff, setShowModelDiff] = useState(false);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showSparklines, setShowSparklines] = useState(false);

  const snapshot = run?.model_snapshot || model;
  const cfg = run?.experiment_config || {};
  const result = run?.results;
  const outputIds = result ? Object.keys(result.timeSeries || {}) : [];

  const allVars = useMemo(() => [
    ...(snapshot?.stocks || []),
    ...(snapshot?.flows || []),
    ...(snapshot?.auxiliaries || []),
  ], [snapshot]);
  const getName = id => allVars.find(v => v.id === id)?.name || id;
  const getUnit = id => { const v = allVars.find(v => v.id === id); return v?.units ?? v?.outputUnits; };

  const seriesList = useMemo(() => expandSeries(result, snapshot), [result, snapshot]);
  const chartData = useMemo(() => buildChartData(result, seriesList, cfg), [result, seriesList, cfg]);
  const seriesForChart = useMemo(() => outputIds.map(id => ({ key: id, id, label: getName(id), unit: getUnit(id) })), [outputIds, allVars]);

  useEffect(() => {
    setView('Overlay');
    setScrubIndex(0);
    setPlaying(false);
    setShowSeriesPanel(false);
    setHiddenKeys(computeDefaultHiddenKeys(seriesList, snapshot?.experimentDefaults?.outputVariables));
  }, [run?.id, seriesList, snapshot]);

  function toggleSeriesKey(key) {
    setHiddenKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const goalsEval = result && snapshot?.goals ? evaluateGoals(snapshot.goals, result, snapshot) : [];

  const modelDiff = useMemo(() => {
    if (!showModelDiff || !run?.model_snapshot) return null;
    const snap = run.model_snapshot;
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
    return { added, removed, changed };
  }, [showModelDiff, run, model]);

  function badge(label, color) {
    return <span style={{ fontSize: '10px', fontWeight: 600, color, border: `1px solid ${color}44`, borderRadius: 3, padding: '1px 6px', marginRight: '4px' }}>{label}</span>;
  }

  if (!run) {
    return (
      <div style={{ padding: t.space.lg, color: d.textMuted, fontSize: t.fontSize.sm }}>
        No run selected. Choose a run from the dropdown above.
      </div>
    );
  }

  return (
    <div style={{ padding: `${t.space.lg} clamp(16px, 4vw, 48px)`, display: 'flex', flexDirection: 'column', gap: t.space.lg }}>

      {/* Run metadata */}
      <ResultsSection id="metadata" label="Run details" defaultOpen={true}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: t.space.md }}>
          <MetadataItem label="Label" value={run.run_label || 'Untitled run'} />
          <MetadataItem label="Method" value={(cfg.integrationMethod || 'rk4').toUpperCase()} />
          <MetadataItem label="DT" value={String(cfg.dt ?? '—')} />
          <MetadataItem label="Stop time" value={String(cfg.stopTime ?? '—')} />
          <MetadataItem label="Seed" value={String(run.base_seed ?? '—')} />
          <MetadataItem label="Warmup" value={String(cfg.warmupPeriod ?? '0')} />
          <MetadataItem label="Stochastic" value={cfg.stochasticTerms ? 'Yes' : 'No'} />
          <MetadataItem label="Engine" value={`v${run.engine_version}`} />
          <MetadataItem label="Run at" value={new Date(run.run_at).toLocaleString()} spanAll />
        </div>
      </ResultsSection>

      {/* Metrics */}
      <ResultsSection id="metrics" label="Metrics" badge={outputIds.length} defaultOpen={true}>
        <ResultsMetricCards result={result} model={snapshot} hiddenKeys={hiddenKeys} />
      </ResultsSection>

      {/* Goals */}
      {snapshot?.goals?.length > 0 && (
        <ResultsSection id="goals" label="Goals" badge={goalsEval.filter(g => g.evaluated).length} defaultOpen={true}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
            {goalsEval.map(g => {
              const pass = g.evaluated && g.pass;
              const fail = g.evaluated && !g.pass;
              return (
                <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, background: d.bg, padding: '6px 10px', borderRadius: t.radius.sm, border: `1px solid ${d.border}` }}>
                  <span style={{ fontSize: '12px', color: pass ? d.success : fail ? d.danger : d.textMuted, flexShrink: 0 }}>{g.evaluated ? (pass ? '✓' : '✗') : '—'}</span>
                  <span style={{ flex: 1, fontSize: t.fontSize.sm, color: d.text }}>{g.label}</span>
                  <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{g.actual != null ? formatNumber(g.actual) : '—'} {g.operator} {g.target}</span>
                </div>
              );
            })}
          </div>
        </ResultsSection>
      )}

      {/* Charts / tables */}
      <ResultsSection id="charts" label="Results" defaultOpen={true}>
        <div style={{ display: 'flex', gap: t.space.md, marginBottom: t.space.md, borderBottom: `1px solid ${d.border}` }}>
          {(run.model_snapshot ? VIEW_OPTIONS : ['Overlay', 'Table']).map(v => (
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
          >{`Series${showSeriesPanel ? ' ▴' : ' ▾'}`}</button>
        )}
        {showSeriesPanel && (
          <SeriesSelectList series={seriesForChart} hiddenKeys={hiddenKeys} onChange={setHiddenKeys} />
        )}

        {view === 'Flow' ? (
          <ResultsFlowReplay
            model={run.model_snapshot}
            displayResult={result}
            scrubIndex={scrubIndex}
            onScrubIndexChange={setScrubIndex}
            playing={playing}
            onPlayingChange={setPlaying}
            showSparklines={showSparklines}
            onShowSparklinesChange={setShowSparklines}
            seriesList={seriesForChart}
            chartData={chartData}
            hiddenKeys={hiddenKeys}
            onToggleKey={toggleSeriesKey}
          />
        ) : view === 'Table' ? (
          <ResultsTable result={result} model={snapshot} hiddenKeys={hiddenKeys} />
        ) : view === 'Per variable' ? (
          <ResultsPerVariableGrid model={snapshot} seriesList={seriesForChart} chartData={chartData} hiddenKeys={hiddenKeys} />
        ) : (
          <ResultsChartCard
            title="Overlay"
            color={d.accent}
            sourceLabel={isCalendarModeEnabled(cfg) ? 'Calendar time' : cfg?.timeUnit && cfg.timeUnit !== 'unitless' ? `Time (${cfg.timeUnit})` : 'Time'}
            statItems={[
              { label: 'Variables', value: outputIds.length },
              { label: 'Steps', value: result?.timeAxis?.length || 0 },
            ]}
          >
            {chartData.length > 0 && (
              <ResultsChart
                mode="overlay"
                data={chartData}
                series={seriesForChart.filter(s => !hiddenKeys.has(s.key))}
                height={320}
                hiddenKeys={hiddenKeys}
                onToggleKey={toggleSeriesKey}
                xLabel={isCalendarModeEnabled(cfg) ? 'Date' : (cfg?.timeUnit && cfg.timeUnit !== 'unitless' ? `Time (${cfg.timeUnit})` : undefined)}
                dateMode={isCalendarModeEnabled(cfg)}
                brush
                exportFilename={`${(run.run_label || 'run').replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.png`}
              />
            )}
          </ResultsChartCard>
        )}
      </ResultsSection>

      {/* Model changes */}
      {run.model_snapshot && (
        <ResultsSection id="diff" label="Model changes" defaultOpen={false}>
          <button
            onClick={() => setShowModelDiff(s => !s)}
            style={{ padding: '7px 14px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.accent }}
          >{showModelDiff ? 'Hide model changes' : 'Show model changes'}</button>
          {modelDiff && (
            <div style={{ marginTop: t.space.sm, padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.xs, display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
              {modelDiff.added.length > 0 && (
                <div>
                  <div style={{ fontWeight: t.fontWeight.semibold, color: d.success, marginBottom: '4px' }}>{`Added (${modelDiff.added.length})`}</div>
                  {modelDiff.added.map(v => <div key={v.id}>{badge('NEW', d.success)}{`${v.type.slice(0, -1)}: ${v.name}`}</div>)}
                </div>
              )}
              {modelDiff.removed.length > 0 && (
                <div>
                  <div style={{ fontWeight: t.fontWeight.semibold, color: d.danger, marginBottom: '4px' }}>{`Removed (${modelDiff.removed.length})`}</div>
                  {modelDiff.removed.map(v => <div key={v.id}>{badge('DEL', d.danger)}{`${v.type.slice(0, -1)}: ${v.name}`}</div>)}
                </div>
              )}
              {modelDiff.changed.length > 0 && (
                <div>
                  <div style={{ fontWeight: t.fontWeight.semibold, color: d.warning, marginBottom: '4px' }}>{`Changed (${modelDiff.changed.length})`}</div>
                  {modelDiff.changed.map(v => (
                    <div key={v.id}>
                      {badge('CHG', d.warning)}{`${v.type.slice(0, -1)}: ${v.name}`}
                      <span style={{ color: d.danger, marginLeft: '4px' }}>{`${v.was.initialEquation ?? v.was.equation ?? v.was.value ?? '?'}`}</span>
                      {' → '}
                      <span style={{ color: d.success }}>{`${v.now.initialEquation ?? v.now.equation ?? v.now.value ?? '?'}`}</span>
                    </div>
                  ))}
                </div>
              )}
              {modelDiff.added.length === 0 && modelDiff.removed.length === 0 && modelDiff.changed.length === 0 && (
                <div style={{ color: d.textMuted }}>No changes — current model matches the snapshot used for this run.</div>
              )}
            </div>
          )}
        </ResultsSection>
      )}

    </div>
  );
}

function MetadataItem({ label, value, spanAll }) {
  const { C: d } = useTheme();
  return (
    <div style={{ gridColumn: spanAll ? '1 / -1' : undefined, background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: t.space.sm }}>
      <div style={{ fontSize: '9px', fontWeight: t.fontWeight.bold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '2px' }}>{label}</div>
      <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  );
}
