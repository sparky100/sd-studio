import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { lineStyle } from './resultsSeries.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { isCalendarModeEnabled } from '../../engine/calendarTime.js';

// The "Per variable" results view — one small chart per output series, laid
// out in an auto-filling grid. Hovering any tile highlights the same time
// point across every other tile (shared `syncId`). Variables hidden via the
// Series panel (see ExecutePanel/SeriesSelectList) are filtered out here.
export default function ResultsPerVariableGrid({ model, seriesList, chartData, hiddenKeys }) {
  const { C: d } = useTheme();
  const dateMode = isCalendarModeEnabled(model.experimentDefaults);
  const xLabel = dateMode
    ? 'Date'
    : model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless'
      ? `Time (${model.experimentDefaults.timeUnit})`
      : 'Time';

  const visible = hiddenKeys ? seriesList.filter(s => !hiddenKeys.has(s.key)) : seriesList;

  if (visible.length === 0) {
    return (
      <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>
        No variables selected — use the Series panel above to choose which ones to display.
      </p>
    );
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: t.space.md }}>
      {visible.map(s => {
        const seriesData = chartData.map(row => ({ time: row.time, date: row.date, [s.key]: row[s.key] }));
        return (
          <div key={s.key} style={{ background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.sm }}>
            <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: '4px' }}>{s.label}</div>
            <ResultsChart
              mode="small-multiple"
              data={seriesData}
              series={[{ key: s.key, label: s.label, unit: s.unit, ...lineStyle(s.id, model) }]}
              syncId="pervar-grid"
              showLegend={false}
              xLabel={xLabel}
              dateMode={dateMode}
            />
          </div>
        );
      })}
    </div>
  );
}
