import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { lineStyle } from './resultsSeries.js';
import { isCalendarModeEnabled } from '../../engine/calendarTime.js';
import { buildEmpiricalReferenceDots } from './empiricalData.js';
import { colorForId } from '../shared/charts/seriesColor.js';

// The "Overlay" results view — all output series on one line chart, with an
// optional faded/dashed baseline overlay for comparison against the last
// non-slider run (see ExecutePanel's baselineRef), a clickable legend to
// show/hide individual series, a time-range brush, and PNG export.
export default function ResultsOverlayChart({
  model, seriesList, combinedChartData, showBaseline, baselineSeries,
  hiddenKeys, onToggleKey, result,
}) {
  const dateMode = isCalendarModeEnabled(model.experimentDefaults);
  const xLabel = dateMode
    ? 'Date'
    : model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless'
      ? `Time (${model.experimentDefaults.timeUnit})`
      : 'Time';

  const referenceDots = buildEmpiricalReferenceDots(model, result, colorForId);

  // ResultsChart renders one <Line> (and, via Recharts' auto-legend, one
  // legend entry) per entry in `series` — hiddenKeys alone only strikes
  // through/hides the *line*, it doesn't shrink the legend (Recharts builds
  // its legend from series.map, not from hiddenKeys). So filtering the
  // series/baselineSeries arrays themselves, not just relying on the `hide`
  // prop, is what actually keeps the legend down to the visible set —
  // toggling a series in SeriesSelectList or by clicking the legend still
  // works exactly as before, it just now makes the entry disappear/reappear
  // instead of only striking it through.
  const series = seriesList
    .filter(s => !hiddenKeys?.has(s.key))
    .map(s => ({ key: s.key, label: s.label, unit: s.unit, ...lineStyle(s.id, model) }));
  const visibleBaselineSeries = showBaseline ? baselineSeries.filter(s => !hiddenKeys?.has(s.key)) : undefined;

  return (
    <ResultsChart
      mode="overlay"
      data={combinedChartData}
      series={series}
      baselineSeries={visibleBaselineSeries}
      referenceDots={referenceDots}
      hiddenKeys={hiddenKeys}
      onToggleKey={onToggleKey}
      xLabel={xLabel}
      dateMode={dateMode}
      brush
      exportFilename={`${model.name || 'model'}_overlay.png`}
    />
  );
}
