import { useRef, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Brush, ResponsiveContainer, ReferenceDot } from 'recharts';
import t from '../tokens.js';
import { useTheme } from '../ThemeContext.jsx';
import { colorForId } from './seriesColor.js';
import { formatAxisTick, formatTooltipValue, formatDateTick } from './formatValue.js';
import { exportChartAsPng } from './chartExport.js';
import { IconDownload } from '../Icon.jsx';

function stripBaselinePrefix(dataKey) {
  return typeof dataKey === 'string' && dataKey.startsWith('baseline_') ? dataKey.slice(9) : dataKey;
}

// Shared line-chart primitive for every results view (Overlay, Per-variable
// grid, Scenario/Sensitivity comparisons, Run history).
// Deliberately model-unaware — callers resolve `series`/`data` themselves
// (see resultsSeries.js / buildOverlayChartData) — so it works equally for
// "one line per output variable" and "one line per run" call sites.
export default function ResultsChart({
  mode = 'overlay', // 'overlay' | 'small-multiple'
  data,
  series,
  height,
  xLabel,
  showTooltip = true,
  showLegend = mode === 'overlay',
  hiddenKeys,
  onToggleKey,
  syncId,
  brush = false,
  baselineSeries,
  referenceDots = [], // [{ time, value, color, label? }]
  exportFilename,
  emptyMessage = 'No data to display.',
  loading = false,
  dateMode = false,
}) {
  const { C: d, resolvedThemeId } = useTheme();
  const containerRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const chartPalette = resolvedThemeId === 'light' ? t.chartColorsLight : t.chartColors;

  const resolvedHeight = height ?? (mode === 'overlay' ? 320 : 120);
  const tickFontSize = mode === 'small-multiple' ? t.chartTick.small : t.chartTick.base;
  const unitByKey = Object.fromEntries((series || []).map(s => [s.key, s.unit]));

  function handleLegendClick(entry) {
    if (!onToggleKey) return;
    onToggleKey(stripBaselinePrefix(entry.dataKey));
  }

  function legendFormatter(value, entry) {
    const hidden = onToggleKey && hiddenKeys?.has(stripBaselinePrefix(entry.dataKey));
    return (
      <span style={{ textDecoration: hidden ? 'line-through' : 'none', opacity: hidden ? 0.5 : 1, cursor: onToggleKey ? 'pointer' : 'default' }}>
        {value}
      </span>
    );
  }

  async function handleExport() {
    if (!containerRef.current || exporting) return;
    setExporting(true);
    try {
      await exportChartAsPng(containerRef.current, exportFilename, d.surface);
    } finally {
      setExporting(false);
    }
  }

  const placeholderStyle = {
    height: resolvedHeight, display: 'flex', alignItems: 'center', justifyContent: 'center',
    border: `1px dashed ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: t.fontSize.xs,
  };

  const isEmpty = !loading && (!data || data.length === 0 || !series || series.length === 0);
  const xKey = dateMode ? 'date' : 'time';

  return (
    <div>
      {exportFilename && !loading && !isEmpty && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: t.space.xs }}>
          <button
            onClick={handleExport} disabled={exporting}
            style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: exporting ? 'default' : 'pointer', fontSize: t.fontSize.xs, color: d.text, opacity: exporting ? 0.6 : 1 }}
          >{exporting ? 'Exporting…' : <><IconDownload size={12} />PNG</>}</button>
        </div>
      )}
      <div ref={containerRef}>
        {loading ? (
          <div style={placeholderStyle}>Loading…</div>
        ) : isEmpty ? (
          <div style={placeholderStyle}>{emptyMessage}</div>
        ) : (
          <ResponsiveContainer width="100%" height={resolvedHeight}>
            <LineChart data={data} syncId={syncId} margin={{ top: 5, right: mode === 'overlay' ? 20 : 5, bottom: 5, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={d.chartGrid} vertical={false} />
              <XAxis
                dataKey={xKey} stroke={d.textMuted} tick={{ fontSize: tickFontSize, fill: d.textMuted }}
                tickFormatter={dateMode ? formatDateTick : undefined}
                label={xLabel ? { value: xLabel, position: 'insideBottomRight', offset: mode === 'overlay' ? -5 : -3, fontSize: tickFontSize, fill: d.textMuted } : undefined}
              />
              <YAxis
                stroke={d.textMuted} tick={{ fontSize: tickFontSize, fill: d.textMuted }}
                width={mode === 'small-multiple' ? 40 : undefined} tickFormatter={formatAxisTick}
              />
              {showTooltip && (
                <Tooltip
                  contentStyle={{ fontSize: '12px', background: d.surfaceAlt, border: `1px solid ${d.border}`, color: d.text }}
                  labelFormatter={dateMode ? formatDateTick : undefined}
                  formatter={(value, name, props) => [formatTooltipValue(value, unitByKey[stripBaselinePrefix(props.dataKey)]), name]}
                />
              )}
              {showLegend && (
                // Recharts allocates the legend's height out of the SAME
                // fixed `resolvedHeight` given to the whole chart — with
                // few series that's invisible, but with many the legend
                // wraps to several rows and squeezes the actual plot area
                // down with it (the "compressed graph" reported with many
                // parameters visible). A fixed `height` + matching
                // scrollable wrapperStyle caps the legend's footprint
                // regardless of series count, so the plot's share of
                // resolvedHeight stays constant instead of shrinking
                // further every time another series is shown.
                <Legend
                  height={64}
                  wrapperStyle={{ fontSize: '12px', color: d.textMuted, maxHeight: '64px', overflowY: 'auto', paddingTop: '4px' }}
                  onClick={onToggleKey ? handleLegendClick : undefined}
                  formatter={legendFormatter}
                />
              )}
              {series.map(s => (
                <Line
                  key={s.key} type="monotone" dataKey={s.key} name={s.label}
                  stroke={s.color ?? colorForId(s.colorKey ?? s.key, chartPalette)}
                  strokeWidth={s.strokeWidth ?? 2} strokeDasharray={s.strokeDasharray}
                  dot={false} hide={hiddenKeys?.has(s.key)}
                />
              ))}
              {baselineSeries?.map(s => (
                <Line
                  key={`baseline_${s.key}`} type="monotone" dataKey={`baseline_${s.key}`} name={`${s.label} (baseline)`}
                  stroke={s.color ?? colorForId(s.colorKey ?? s.key, chartPalette)}
                  strokeWidth={2} strokeDasharray="6 3" opacity={0.7}
                  dot={false} hide={hiddenKeys?.has(s.key)}
                />
              ))}
              {referenceDots.map((dot, i) => (
                <ReferenceDot
                  key={i}
                  x={dateMode ? dot.date : dot.time}
                  y={dot.value}
                  r={4}
                  fill={dot.color || d.accent}
                  stroke="none"
                  label={dot.label ? { value: dot.label, position: 'top', fontSize: 10, fill: d.textMuted } : false}
                />
              ))}
              {brush && <Brush dataKey={xKey} tickFormatter={dateMode ? formatDateTick : undefined} height={20} stroke={d.accent} fill={d.surfaceAlt} travellerWidth={8} />}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
