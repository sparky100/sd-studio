import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { lineStyle } from './resultsSeries.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The "Overlay" results view — all output series on one line chart, with an
// optional faded/dashed baseline overlay for comparison against the last
// non-slider run (see ExecutePanel's baselineRef).
export default function ResultsOverlayChart({ model, seriesList, combinedChartData, showBaseline, baselineSeries }) {
  const { C: d } = useTheme();

  return (
    <ResponsiveContainer width="100%" height={320}>
      <LineChart data={combinedChartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={d.chartGrid} />
        <XAxis
          dataKey="time" stroke={d.textMuted} tick={{ fontSize: 11, fill: d.textMuted }}
          label={{ value: (model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless') ? `Time (${model.experimentDefaults.timeUnit})` : 'Time', position: 'insideBottomRight', offset: -5, fontSize: 11, fill: d.textMuted }}
        />
        <YAxis stroke={d.textMuted} tick={{ fontSize: 11, fill: d.textMuted }} />
        <Tooltip contentStyle={{ fontSize: '12px', background: d.surfaceAlt, border: `1px solid ${d.border}`, color: d.text }} />
        <Legend wrapperStyle={{ fontSize: '12px', color: d.textMuted }} />
        {seriesList.map((s, i) => {
          const style = lineStyle(s.id, model);
          return (
            <Line
              key={s.key} type="monotone" dataKey={s.key}
              name={s.label}
              stroke={t.chartColors[i % t.chartColors.length]}
              strokeWidth={style.strokeWidth}
              strokeDasharray={style.strokeDasharray}
              dot={false}
            />
          );
        })}
        {/* Baseline overlay series (faded, dashed) */}
        {showBaseline && baselineSeries.map((s, i) => {
          const baseColor = t.chartColors[i % t.chartColors.length];
          return (
            <Line
              key={`baseline_${s.key}`} type="monotone" dataKey={`baseline_${s.key}`}
              name={`${s.label} (baseline)`}
              stroke={baseColor} strokeWidth={2} strokeDasharray="6 3" dot={false}
              opacity={0.7}
            />
          );
        })}
      </LineChart>
    </ResponsiveContainer>
  );
}
