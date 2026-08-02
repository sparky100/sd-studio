import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { lineStyle } from './resultsSeries.js';
import { isCalendarModeEnabled } from '../../engine/calendarTime.js';

// The "Overlay" results view — all output series on one line chart, with an
// optional faded/dashed baseline overlay for comparison against the last
// non-slider run (see ExecutePanel's baselineRef), a clickable legend to
// show/hide individual series, a time-range brush, and PNG export.
export default function ResultsOverlayChart({
  model, seriesList, combinedChartData, showBaseline, baselineSeries,
  hiddenKeys, onToggleKey,
}) {
  const dateMode = isCalendarModeEnabled(model.experimentDefaults);
  const xLabel = dateMode
    ? 'Date'
    : model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless'
      ? `Time (${model.experimentDefaults.timeUnit})`
      : 'Time';

  const series = seriesList.map(s => ({ key: s.key, label: s.label, unit: s.unit, ...lineStyle(s.id, model) }));

  return (
    <ResultsChart
      mode="overlay"
      data={combinedChartData}
      series={series}
      baselineSeries={showBaseline ? baselineSeries : undefined}
      hiddenKeys={hiddenKeys}
      onToggleKey={onToggleKey}
      xLabel={xLabel}
      dateMode={dateMode}
      brush
      exportFilename={`${model.name || 'model'}_overlay.png`}
    />
  );
}
