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
  expandSeries, buildAggregateSeries, buildChartData, groupBySubModel, maskToGroup,
  mergeComparisonData, mergeBaselineData, seriesForSegment, segmentChoicesFor, ALL_SEGMENTS, SEPARATE_SEGMENTS,
} from './resultsSeries.js';
import SegmentPicker from '../shared/SegmentPicker.jsx';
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
  // Which segment the results below read. One scope for the metrics, the
  // charts, the Data table and the financial table, so they cannot disagree.
  const [segmentChoice, setSegmentChoice] = useState(null);

  const seriesList = useMemo(() => expandSeries(result, model), [result, model]);
  // One combined series per subscripted variable, available under "All
  // segments". The chart data carries both readings; the visible list is
  // what filters it.
  const aggregateSeries = useMemo(() => buildAggregateSeries(result, model), [result, model]);
  const allSeries = useMemo(() => [...seriesList, ...aggregateSeries], [seriesList, aggregateSeries]);
  // The picker's choices come from the series the user is actually curating
  // (outputVariables) so the default segment cannot belong only to a hidden
  // variable and blank the visible charts. If everything is hidden, fall
  // back to every recorded series so the picker still works.
  const choiceSeries = useMemo(
    () => {
      const curated = seriesList.filter(s => !hiddenKeys?.has(s.key));
      return curated.length > 0 ? curated : seriesList;
    },
    [seriesList, hiddenKeys],
  );
  const segmentChoices = useMemo(() => segmentChoicesFor(choiceSeries, { separate: true }), [choiceSeries]);
  const chosenSegment = useMemo(() => {
    if (segmentChoice === SEPARATE_SEGMENTS && segmentChoices.some(c => c.value === SEPARATE_SEGMENTS)) return SEPARATE_SEGMENTS;
    if (segmentChoice === ALL_SEGMENTS && segmentChoices.some(c => c.value === ALL_SEGMENTS)) return ALL_SEGMENTS;
    if (segmentChoice && segmentChoices.some(c => c.value === segmentChoice)) return segmentChoice;
    // The editor keeps its long-standing per-element view by default; only
    // a model with no segments has no choice at all.
    return segmentChoices.some(c => c.value === SEPARATE_SEGMENTS)
      ? SEPARATE_SEGMENTS
      : (segmentChoices.find(c => c.value !== ALL_SEGMENTS)?.value ?? null);
  }, [segmentChoice, segmentChoices]);
  // An aggregate is hidden when every one of its elements is hidden, so the
  // default "curated outputs only" rule still applies to the combined line.
  const visibleSeries = useMemo(() => {
    const scoped = seriesForSegment(seriesList, aggregateSeries, chosenSegment);
    if (chosenSegment !== ALL_SEGMENTS || !hiddenKeys) return scoped;
    return scoped.filter(s => !s.aggregate || (s.elements || []).some(el => !hiddenKeys.has(`${s.id}::${el}`)));
  }, [seriesList, aggregateSeries, chosenSegment, hiddenKeys]);
  // The table/statement scope: "each segment separately" means no filter at
  // all, a real element is that element, and "All segments" is the combined
  // column.
  const scopedElement = chosenSegment === ALL_SEGMENTS || chosenSegment === SEPARATE_SEGMENTS
    ? undefined
    : (chosenSegment ?? undefined);
  const scopedAggregate = chosenSegment === ALL_SEGMENTS;
  const visibleMetricCount = visibleSeries.filter(s => !hiddenKeys?.has(s.key)).length;
  const chartData = useMemo(() => buildChartData(result, allSeries, model?.experimentDefaults), [result, allSeries, model]);
  const hasData = chartData.length > 0 && visibleSeries.length > 0;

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
  const resultGroups = useMemo(() => groupBySubModel(visibleSeries, model || {}), [visibleSeries, model]);

  function id(name) { return `${idPrefix}${name}`; }

  return (
    <>
      {!zenMode && (
        <ResultsSection
          id={id('metrics')} label="Metrics" badge={visibleSeries.length}
          badgeTitle={`${visibleSeries.length} variables recorded in this model — showing ${visibleMetricCount} curated output variable${visibleMetricCount === 1 ? '' : 's'} below (change these in ⚙ Settings → Output sections)`}
          defaultOpen={false}
        >
          {resultGroups ? resultGroups.map(g => (
            <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
              <ResultsMetricCards result={result} model={model} seriesList={g.items} hiddenKeys={maskToGroup(hiddenKeys ?? new Set(), allSeries, g.items)} />
            </ResultsSubGroup>
          )) : (
            <ResultsMetricCards result={result} model={model} seriesList={visibleSeries} hiddenKeys={hiddenKeys} />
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
            {segmentChoices.length > 0 && (
              <SegmentPicker choices={segmentChoices} value={chosenSegment} onChange={setSegmentChoice} compact />
            )}
            {visibleSeries.length > 0 && view !== 'Table' && (
              <button
                onClick={() => setShowSeriesPanel(s => !s)}
                style={{ marginBottom: t.space.sm, padding: '5px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
              >{`Series${showSeriesPanel ? ' ▴' : ' ▾'}`}</button>
            )}
            {showSeriesPanel && view !== 'Table' && (
              <SeriesSelectList series={visibleSeries} hiddenKeys={hiddenKeys ?? new Set()} onChange={onHiddenKeysChange} />
            )}

            {view === 'Table' ? (
              <ResultsTable
                result={result}
                model={model}
                comparisons={gridComparisons}
                hiddenKeys={hiddenKeys}
                dateMode={dateMode}
                runMeta={runMeta}
                element={scopedElement}
                aggregate={scopedAggregate}
              />
            ) : view === 'Statement' ? (
              <StatementPanel
                model={model}
                result={result}
                comparisons={comparisons}
                onChangeModel={onChangeModel}
                element={scopedElement}
                aggregate={scopedAggregate}
              />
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
                  model={model} seriesList={visibleSeries} combinedChartData={overlayChartData}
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
                <ResultsPerVariableGrid model={model} seriesList={visibleSeries} chartData={gridChartData} comparisonRuns={gridComparisons} hiddenKeys={hiddenKeys} dateMode={dateMode} onTraceVariable={onTraceVariable} />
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
