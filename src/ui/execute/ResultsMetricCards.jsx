import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { expandSeries } from './resultsSeries.js';

function formatNumber(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 10000 || (Math.abs(v) < 0.001 && v !== 0)) return v.toExponential(2);
  return Math.round(v * 1000) / 1000;
}

export default function ResultsMetricCards({ result, model }) {
  const { C: d } = useTheme();
  if (!result?.timeSeries || Object.keys(result.timeSeries).length === 0) return null;

  const seriesList = expandSeries(result, model);

  const metrics = seriesList.map(s => {
    const rawSeries = result.timeSeries[s.id];
    const values = s.element !== null
      ? rawSeries.map(v => v?.[s.element]).filter(v => typeof v === 'number' && Number.isFinite(v))
      : rawSeries.filter(v => typeof v === 'number' && Number.isFinite(v));

    if (values.length === 0) return null;

    const peak = Math.max(...values);
    const last = values[values.length - 1];
    const avg = values.reduce((a, b) => a + b, 0) / values.length;

    return {
      key: s.key,
      label: s.label,
      unit: s.unit,
      peak,
      avg,
      last,
    };
  }).filter(Boolean);

  if (metrics.length === 0) return null;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: t.space.md }}>
      {metrics.map(m => (
        <div key={m.key} style={{ background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md }}>
          <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.textMuted, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: t.space.sm }}>
            {m.label}{m.unit ? ` (${m.unit})` : ''}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: t.space.sm }}>
            <MetricItem label="Peak" value={m.peak} color={d.accent} />
            <MetricItem label="Avg" value={m.avg} color={d.text} />
            <MetricItem label="Last" value={m.last} color={d.success} />
          </div>
        </div>
      ))}
    </div>
  );
}

function MetricItem({ label, value, color }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: '10px', color, fontWeight: t.fontWeight.bold, marginBottom: '2px' }}>{formatNumber(value)}</div>
      <div style={{ fontSize: '9px', color, opacity: 0.7, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
    </div>
  );
}
