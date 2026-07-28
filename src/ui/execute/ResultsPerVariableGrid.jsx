import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from 'recharts';
import { lineStyle } from './resultsSeries.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The "Per variable" results view — one small chart per output series, laid
// out in an auto-filling grid.
export default function ResultsPerVariableGrid({ model, seriesList, chartData }) {
  const { C: d } = useTheme();

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: t.space.md }}>
      {seriesList.map((s, i) => {
        const style = lineStyle(s.id, model);
        const seriesData = chartData.map(row => ({ time: row.time, [s.key]: row[s.key] }));
        return (
          <div key={s.key} style={{ background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.sm }}>
            <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: '4px' }}>{s.label}</div>
            <ResponsiveContainer width="100%" height={120}>
              <LineChart data={seriesData} margin={{ top: 5, right: 5, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={d.chartGrid} />
                <XAxis
                  dataKey="time" stroke={d.textMuted} tick={{ fontSize: 10, fill: d.textMuted }}
                  label={{ value: (model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless') ? `Time (${model.experimentDefaults.timeUnit})` : 'Time', position: 'insideBottomRight', offset: -3, fontSize: 10, fill: d.textMuted }}
                />
                <YAxis stroke={d.textMuted} tick={{ fontSize: 10, fill: d.textMuted }} width={40} />
                <Line type="monotone" dataKey={s.key} stroke={t.chartColors[i % t.chartColors.length]} strokeWidth={style.strokeWidth} strokeDasharray={style.strokeDasharray} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        );
      })}
    </div>
  );
}
