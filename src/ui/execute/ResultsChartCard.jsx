import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

function formatNumber(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  const rounded = Math.round(v * 10) / 10;
  // See ResultsMetricCards.jsx's formatNumber for why: a genuinely nonzero
  // value that rounds away to 0.0 at one decimal place (|v| < 0.05) would
  // otherwise display as bare "0", reading as "nothing happened".
  if (rounded === 0 && v !== 0) return v.toExponential(2);
  if (Math.abs(v) >= 10000) return v.toExponential(2);
  return rounded;
}

export default function ResultsChartCard({ title, color, sourceLabel, statItems, children }) {
  const { C: d } = useTheme();
  return (
    <div style={{
      background: d.surface,
      border: `1px solid ${d.border}`,
      borderRadius: t.radius.md,
      padding: t.space.md,
      display: 'flex', flexDirection: 'column', gap: t.space.sm,
      minWidth: 0,
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: t.space.sm, minWidth: 0 }}>
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: color, flexShrink: 0, marginTop: '4px', display: 'inline-block' }} />
          <span title={title} style={{
            fontSize: t.fontSize.base,
            color: d.text,
            fontWeight: t.fontWeight.bold,
            lineHeight: 1.4,
            minWidth: 0,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{title}</span>
        </div>
        {sourceLabel && (
          <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, paddingLeft: '17px' }}>Source: {sourceLabel}</span>
        )}
      </div>
      {children}
      {statItems?.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(statItems.length, 4)}, 1fr)`, gap: t.space.sm }}>
          {statItems.map(item => (
            <div key={item.label} style={{ background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: t.space.sm, textAlign: 'center' }}>
              <div style={{ fontSize: '9px', fontWeight: t.fontWeight.bold, color: item.color || d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>{item.label}</div>
              <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, color: d.text }}>{formatNumber(item.value)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
