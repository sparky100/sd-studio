import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { expandSeries } from './resultsSeries.js';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';

function formatNumber(v) {
  // Magnitude-scaled precision (see formatDisplayNumber) means a value that's
  // negligibly small — e.g. 7e-149 — just rounds to "0" instead of falling
  // back to unreadable exponential notation for something that's zero in
  // any practical sense. Exponential is reserved for genuinely huge values.
  return formatDisplayNumber(v, { exponentialAbove: 100000 });
}

export default function ResultsMetricCards({ result, model, hiddenKeys }) {
  const { C: d } = useTheme();
  if (!result?.timeSeries || Object.keys(result.timeSeries).length === 0) return null;

  // Respect the same Output Variables setting (RunSettingsPanel.jsx) every
  // other results view already filters by — this used to show a card for
  // literally every recorded variable regardless of what the user actually
  // asked to see.
  const seriesList = expandSeries(result, model).filter(s => !hiddenKeys?.has(s.key));

  const metrics = seriesList.map(s => {
    const rawSeries = result.timeSeries[s.id];
    const values = s.element !== null
      ? rawSeries.map(v => v?.[s.element]).filter(v => typeof v === 'number' && Number.isFinite(v))
      : rawSeries.filter(v => typeof v === 'number' && Number.isFinite(v));

    if (values.length === 0) return null;

    // Not Math.max(...values): spreading a long time series as call
    // arguments blows V8's call-stack limit past roughly 100k elements —
    // an ordinary outcome for a fine-timestep, long-horizon run (dt can go
    // as low as 0.001 with no cap on stop time).
    const peak = values.reduce((a, b) => Math.max(a, b), -Infinity);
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
