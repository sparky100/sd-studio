import { useState, useMemo } from 'react';
import ResultsSection from './ResultsSection.jsx';
import ResultsSubGroup from './ResultsSubGroup.jsx';
import ResultsMetricCards from './ResultsMetricCards.jsx';
import ResultsParametersSection from './ResultsParametersSection.jsx';
import ResultsPerVariableGrid from './ResultsPerVariableGrid.jsx';
import ResultsOverlayChart from './ResultsOverlayChart.jsx';
import ResultsTable from './ResultsTable.jsx';
import StatementPanel from './StatementPanel.jsx';
import SeriesSelectList from '../shared/charts/SeriesSelectList.jsx';
import {
  expandSeries, buildChartData, groupBySubModel, maskToGroup,
  mergeComparisonData, mergeBaselineData,
} from './resultsSeries.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The shared "run/results canvas" — Metrics, Parameters, and the Per
// variable/Overlay/Data view switcher, all grouped by sub-model where the
// model actually uses them. Extracted out of ExecutePanel.jsx (the Run tab)
// and ResultsSummaryPanel.jsx (Run History → Summary), which had each grown
// their own near-identical copy of this wiring — this is now the ONE
// canvas every results-producing surface renders, ScenarioPanel.jsx
// included ("the run or results canvas we see is what we need" — user
// request), rather than a third copy.
//
// Deliberately NOT part of this component: the Flow/Diagram view (both
// original callers already special-case it outside their own
// Metrics+Parameters+Charts block, since its canvas wants the full
// remaining height rather than living inside a collapsible section — it
// stays special-cased by the caller), and the view-switcher's own tab
// buttons (each caller renders those differently — RunControls' toolbar
// for the Run tab, a local tab bar for Summary/Scenarios — this component
// only reads the caller's current `view` to pick a body).
//
// `comparisons`: [{ id, label, series, chartData }] — additional saved-run
// (or scenario-run) comparisons, already built the ordinary way
// (expandSeries/buildChartData against each run's OWN snapshot/config).
// `showBaseline`/`baselineSeries`/`baselineChartData`: the Run tab's own
// legacy single quick-baseline overlay (previous non-slider run) — omitted
// entirely by Summary/Scenarios, which have no such concept.
export default function ResultsCanvas({
  model, result, comparisons = [],
  hiddenKeys, onToggleHiddenKey, onHiddenKeysChange,
  view, dateMode, runMeta, onTraceVariable,
  zenMode = false, onChangeModel = null,
  showBaseline = false, baselineSeries = [], baselineChartData = [],
  idPrefix = '', footer = null,
}) {
  const { C: d } = useTheme();
  const [showSeriesPanel, setShowSeriesPanel] = useState(false);

  const seriesList = useMemo(() => expandSeries(result, model), [result, model]);
  const visibleMetricCount = seriesList.filter(s => !hiddenKeys?.has(s.key)).length;
  const chartData = useMemo(() => buildChartData(result, seriesList, model?.experimentDefaults), [result, seriesList, model]);
  const hasData = chartData.length > 0 && seriesList.length > 0;

  // Grid/Table: no separate baseline mechanism — when shown, it joins the
  // ordinary comparisons list under id 'baseline' (same convention
  // ExecutePanel established), so those two surfaces render it exactly
  // like any other comparison run.
  const gridComparisons = useMemo(() => (
    showBaseline && baselineChartData.length > 0
      ? [{ id: 'baseline', label: 'Baseline', series: baselineSeries, chartData: baselineChartData }, ...comparisons]
      : comparisons
  ), [showBaseline, baselineSeries, baselineChartData, comparisons]);
  const gridChartData = useMemo(() => mergeComparisonData(chartData, gridComparisons), [chartData, gridComparisons]);

  // Overlay keeps the legacy baseline_ prefix (its own faded/dashed look,
  // distinct from the cmp_-prefixed extra comparison runs layered on top).
  const combinedChartData = useMemo(() => (
    showBaseline && baselineChartData.length > 0 ? mergeBaselineData(chartData, baselineChartData) : chartData
  ), [showBaseline, baselineChartData, chartData]);
  const overlayChartData = useMemo(() => mergeComparisonData(combinedChartData, comparisons), [combinedChartData, comparisons]);

  // Results stay grouped by sub-model — the model's own structure, exactly as
  // before output sections existed. Sections order the exports, the report and
  // the published rows, and will drive the financial table; they deliberately
  // do NOT replace sub-model headings here (product decision, October 2026:
  // "the previous grouping of outputs by sub-model was fine").
  const resultGroups = useMemo(() => groupBySubModel(seriesList, model || {}), [seriesList, model]);

  function id(name) { return `${idPrefix}${name}`; }

  return (
    <>
      {!zenMode && (
        <ResultsSection
          id={id('metrics')} label="Metrics" badge={seriesList.length}
          badgeTitle={`${seriesList.length} variables recorded in this model — showing ${visibleMetricCount} curated output variable${visibleMetricCount === 1 ? '' : 's'} below (change these in ⚙ Settings → Output sections)`}
          defaultOpen={false}
        >
          {resultGroups ? resultGroups.map(g => (
            <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
              <ResultsMetricCards result={result} model={model} hiddenKeys={maskToGroup(hiddenKeys ?? new Set(), seriesList, g.items)} />
            </ResultsSubGroup>
          )) : (
            <ResultsMetricCards result={result} model={model} hiddenKeys={hiddenKeys} />
          )}
        </ResultsSection>
      )}

      {/* Parameters — the values that actually produced the results below
          (both constants and stock initial conditions). */}
      {!zenMode && (
        <ResultsSection id={id('parameters')} label="Parameters" defaultOpen={false}>
          <ResultsParametersSection model={model} />
        </ResultsSection>
      )}

      {/* When the caller is showing the Flow/Diagram view instead (its own
          canvas, rendered by the caller right where this section would
          otherwise sit), this "Results" section is skipped entirely — Flow
          replaces it rather than nesting inside it — but Metrics/Parameters
          above stay visible exactly as in every other view (matches the
          original Run tab / Summary behavior: only zenMode, not the view,
          ever hid Metrics/Parameters). */}
      {view !== 'Flow' && (
      <ResultsSection id={id('charts')} label="Results" defaultOpen={true}>
        {!hasData ? (
          <div style={{ height: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px dashed ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: t.fontSize.sm }}>
            No output variables declared.
          </div>
        ) : (
          <>
            {seriesList.length > 0 && view !== 'Table' && (
              <button
                onClick={() => setShowSeriesPanel(s => !s)}
                style={{ marginBottom: t.space.sm, padding: '5px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
              >{`Series${showSeriesPanel ? ' ▴' : ' ▾'}`}</button>
            )}
            {showSeriesPanel && view !== 'Table' && (
              <SeriesSelectList series={seriesList} hiddenKeys={hiddenKeys ?? new Set()} onChange={onHiddenKeysChange} />
            )}

            {view === 'Table' ? (
              <ResultsTable result={result} model={model} comparisons={gridComparisons} hiddenKeys={hiddenKeys} dateMode={dateMode} runMeta={runMeta} />
            ) : view === 'Statement' ? (
              <StatementPanel model={model} result={result} comparisons={comparisons} onChangeModel={onChangeModel} />
            ) : view === 'Overlay' ? (
              resultGroups ? resultGroups.map(g => {
                // Unlike Per variable below, ResultsOverlayChart's
                // baselineSeries/comparisonRuns draw independently of its
                // `seriesList` prop (not per-tile) — both need filtering
                // down to this group's keys too, or every OTHER group's
                // baseline/comparison lines would leak onto every chart.
                const groupKeys = new Set(g.items.map(s => s.key));
                return (
                  <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
                    <ResultsOverlayChart
                      model={model} seriesList={g.items} combinedChartData={overlayChartData}
                      showBaseline={showBaseline} baselineSeries={baselineSeries.filter(s => groupKeys.has(s.key))}
                      comparisonRuns={comparisons.map(run => ({ ...run, series: run.series.filter(s => groupKeys.has(s.key)) }))}
                      hiddenKeys={hiddenKeys} onToggleKey={onToggleHiddenKey} result={result} dateMode={dateMode}
                    />
                  </ResultsSubGroup>
                );
              }) : (
                <ResultsOverlayChart
                  model={model} seriesList={seriesList} combinedChartData={overlayChartData}
                  showBaseline={showBaseline} baselineSeries={baselineSeries} comparisonRuns={comparisons}
                  hiddenKeys={hiddenKeys} onToggleKey={onToggleHiddenKey} result={result} dateMode={dateMode}
                />
              )
            ) : (
              resultGroups ? resultGroups.map(g => (
                <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
                  <ResultsPerVariableGrid model={model} seriesList={g.items} chartData={gridChartData} comparisonRuns={gridComparisons} hiddenKeys={hiddenKeys} dateMode={dateMode} onTraceVariable={onTraceVariable} />
                </ResultsSubGroup>
              )) : (
                <ResultsPerVariableGrid model={model} seriesList={seriesList} chartData={gridChartData} comparisonRuns={gridComparisons} hiddenKeys={hiddenKeys} dateMode={dateMode} onTraceVariable={onTraceVariable} />
              )
            )}
            {footer}
          </>
        )}
      </ResultsSection>
      )}
    </>
  );
}
