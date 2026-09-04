import { useMemo } from 'react';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { compareEmpiricalData } from '../../engine/compareData.js';
import { colorForId } from '../shared/charts/seriesColor.js';
import { formatTooltipValue, formatDisplayNumber, formatPercentValue } from '../shared/charts/formatValue.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

function MetricCard({ label, value, unit }) {
  const { C: d } = useTheme();
  return (
    <div style={{ flex: 1, minWidth: '90px', padding: t.space.sm, background: d.surfaceAlt, borderRadius: t.radius.md, border: `1px solid ${d.border}` }}>
      <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.semibold, color: d.text }}>{value ?? '—'}</div>
      {unit && <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{unit}</div>}
    </div>
  );
}

function MiniFitChart({ name, points, color, unit }) {
  const { C: d } = useTheme();
  const data = useMemo(() => {
    return points.map(p => ({
      time: p.time,
      observed: p.observed,
      simulated: p.simulated,
    }));
  }, [points]);

  return (
    <div style={{ marginBottom: t.space.md }}>
      <ResultsChart
        mode="small-multiple"
        data={data}
        series={[
          { key: 'observed', label: 'Observed', unit, color },
          { key: 'simulated', label: 'Simulated', unit, color: d.textMuted, strokeDasharray: '4 2' },
        ]}
        height={120}
        xLabel="Time"
        showLegend
        exportFilename={`fit_${name.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.png`}
      />
    </div>
  );
}

export default function ModelFitPanel({ model, result }) {
  const { C: d, resolvedThemeId } = useTheme();
  const chartPalette = resolvedThemeId === 'light' ? t.chartColorsLight : t.chartColors;
  const fit = useMemo(() => (result ? compareEmpiricalData(model, result) : { comparisons: [], summary: null }), [model, result]);

  if (!result) {
    return (
      <div style={{ padding: t.space.lg, color: d.textMuted, fontSize: t.fontSize.sm }}>
        Run the model to see empirical-data fit metrics.
      </div>
    );
  }

  if (fit.comparisons.length === 0) {
    return (
      <div style={{ padding: t.space.lg, color: d.textMuted, fontSize: t.fontSize.sm }}>
        No empirical data or reference-mode sketches attached to output variables yet. Add data points to evidence records or sketch a reference mode to enable model-fit comparison.
      </div>
    );
  }

  return (
    <div style={{ padding: t.space.lg, fontFamily: t.fontFamily }}>
      <h3 style={{ fontSize: t.fontSize.md, fontWeight: t.fontWeight.semibold, color: d.text, margin: `0 0 ${t.space.md}` }}>Model Fit</h3>

      {fit.summary && (
        <div style={{ display: 'flex', gap: t.space.sm, flexWrap: 'wrap', marginBottom: t.space.lg }}>
          <MetricCard label="RMSE" value={fit.summary.rmse.toExponential(3)} />
          <MetricCard label="MAE" value={fit.summary.mae.toExponential(3)} />
          <MetricCard label="MAPE" value={formatPercentValue(fit.summary.mape)} />
          <MetricCard label="Points" value={fit.summary.count} />
        </div>
      )}

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: t.space.lg, fontSize: t.fontSize.sm }}>
        <thead>
          <tr style={{ borderBottom: `2px solid ${d.border}` }}>
            <th style={{ textAlign: 'left', padding: '8px', color: d.textMuted }}>Variable</th>
            <th style={{ textAlign: 'right', padding: '8px', color: d.textMuted }}>RMSE</th>
            <th style={{ textAlign: 'right', padding: '8px', color: d.textMuted }}>MAE</th>
            <th style={{ textAlign: 'right', padding: '8px', color: d.textMuted }}>MAPE</th>
            <th style={{ textAlign: 'right', padding: '8px', color: d.textMuted }}>R²</th>
            <th style={{ textAlign: 'right', padding: '8px', color: d.textMuted }}>Points</th>
          </tr>
        </thead>
        <tbody>
          {fit.comparisons.map(c => (
            <tr key={c.variableId} style={{ borderBottom: `1px solid ${d.border}` }}>
              <td style={{ padding: '8px', color: d.text, fontWeight: t.fontWeight.medium }}>{c.name}</td>
              <td style={{ textAlign: 'right', padding: '8px', color: d.text }}>{c.rmse.toExponential(3)}</td>
              <td style={{ textAlign: 'right', padding: '8px', color: d.text }}>{c.mae.toExponential(3)}</td>
              <td style={{ textAlign: 'right', padding: '8px', color: d.text }}>{formatPercentValue(c.mape)}</td>
              <td style={{ textAlign: 'right', padding: '8px', color: d.text }}>{c.r2 != null ? formatDisplayNumber(c.r2) : '—'}</td>
              <td style={{ textAlign: 'right', padding: '8px', color: d.text }}>{c.count}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h4 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, margin: `0 0 ${t.space.md}` }}>Observed vs Simulated</h4>
      {fit.comparisons.map(c => {
        const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
        const v = allVars.find(x => x.id === c.variableId);
        return (
          <div key={c.variableId} style={{ marginBottom: t.space.lg }}>
            <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs }}>
              {c.name} {v?.units ? `(${v.units})` : ''}
            </div>
            <MiniFitChart name={c.name} points={c.points} color={colorForId(c.variableId, chartPalette)} unit={v?.units} />
          </div>
        );
      })}
    </div>
  );
}
