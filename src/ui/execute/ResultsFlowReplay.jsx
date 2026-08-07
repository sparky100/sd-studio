import { useState, useMemo } from 'react';
import VisualDesigner from '../visual-designer/VisualDesigner.jsx';
import TimeScrubber from './TimeScrubber.jsx';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import ResultsSection from './ResultsSection.jsx';
import { normalizeOverlayData } from './ResultsOverlayChart.jsx';
import { lineStyle } from './resultsSeries.js';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The "Flow" results view — the model diagram in read-only replay mode, with
// a floating time badge, a collapsible time-series chart, and a scrubber to
// step through the recorded run. See docs/decisions/ADR-010-canvas-replay.md.
//
// Layout: on desktop (>1024px, !isTablet) the diagram and chart sit
// side-by-side (~2:1) so they never compete for the same vertical space —
// collapsing the chart column lets the diagram reclaim that width. Below
// that width there isn't room for a legible chart column, so it falls back
// to the diagram full-width with the chart stacked underneath (same shape
// as before this layout existed). TimeScrubber always spans full width
// under both, driving whichever layout is showing.
export default function ResultsFlowReplay({
  model, displayResult, scrubIndex, onScrubIndexChange, playing, onPlayingChange,
  showSparklines, onShowSparklinesChange,
  seriesList, chartData, hiddenKeys, onToggleKey,
}) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const isTablet = useMediaQuery(`(max-width: ${t.breakpoints.tablet}px)`);
  const [normalized, setNormalized] = useState(false);
  const [startAtZero, setStartAtZero] = useState(false);
  // Side-by-side column only — mirrors VariableExplorer.jsx's collapsed/
  // onCollapsedChange naming convention (not its position:absolute
  // positioning, which doesn't apply to a real flex sibling like this).
  const [chartOpen, setChartOpen] = useState(true);

  const timeBadge = displayResult
    ? `t = ${Math.round((displayResult.timeAxis?.[scrubIndex] ?? 0) * 1000) / 1000}`
    : null;

  const hasChartData = (chartData?.length ?? 0) > 0;
  // Derived from chartData's own row shape, not model.experimentDefaults —
  // ExecutePanel.jsx builds chartData from the live model's
  // experimentDefaults, but ResultsSummaryPanel.jsx (the saved-run viewer)
  // builds it from that run's own experiment_config snapshot instead,
  // which can differ from the model's current experimentDefaults. Reading
  // the actual rows (buildRow in chartRow.js only adds `date` when there's
  // a usable calendar config) is correct regardless of which call site's
  // config produced them.
  const dateMode = hasChartData && chartData[0].date !== undefined;
  const xKey = dateMode ? 'date' : 'time';

  // Normalize over the FULL series first, then slice to the scrub position
  // — normalizing only the revealed subset would keep rescaling the 0-100
  // range as more points reveal (the line would visibly jump), the same
  // concern the fixed xDomain below addresses for the x-axis.
  const fullData = useMemo(
    () => (hasChartData && normalized ? normalizeOverlayData(chartData, seriesList, undefined) : chartData),
    [hasChartData, normalized, chartData, seriesList],
  );
  const revealedData = useMemo(
    () => (hasChartData ? fullData.slice(0, scrubIndex + 1) : fullData),
    [hasChartData, fullData, scrubIndex],
  );
  // Derived from chartData's own x-field (not displayResult.timeAxis
  // directly) so these stay correct whether dateMode puts the chart in
  // epoch-ms dates or raw simulation time.
  const xDomain = useMemo(
    () => (hasChartData ? [chartData[0][xKey], chartData[chartData.length - 1][xKey]] : undefined),
    [hasChartData, chartData, xKey],
  );
  const cursorX = revealedData?.length ? revealedData[revealedData.length - 1][xKey] : undefined;
  const series = (seriesList || [])
    .filter(s => !hiddenKeys?.has(s.key))
    .map(s => ({ key: s.key, label: s.label, unit: normalized ? '%' : s.unit, ...lineStyle(s.id, model) }));

  // Full vertical room in the side-by-side column vs. squeezed alongside
  // the diagram + scrubber in the stacked fallback — same Legend height:64
  // scroll-cap (ResultsChart.jsx) handles a long series list either way.
  const chartHeight = isTablet ? (isMobile ? 160 : 220) : 360;
  const chartControls = (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: t.space.xs, marginBottom: t.space.xs }}>
        <button
          onClick={() => setStartAtZero(z => !z)}
          aria-pressed={startAtZero}
          style={{ padding: '5px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: startAtZero ? d.accent : 'none', color: startAtZero ? d.accentText : d.text, cursor: 'pointer', fontSize: t.fontSize.xs }}
        >{startAtZero ? 'Fit to data' : 'Start at zero'}</button>
        <button
          onClick={() => setNormalized(n => !n)}
          aria-pressed={normalized}
          style={{ padding: '5px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: normalized ? d.accent : 'none', color: normalized ? d.accentText : d.text, cursor: 'pointer', fontSize: t.fontSize.xs }}
        >{normalized ? 'Show absolute values' : 'Normalize scales'}</button>
      </div>
      <ResultsChart
        mode="overlay"
        data={revealedData}
        series={series}
        xDomain={xDomain}
        cursorX={cursorX}
        hiddenKeys={hiddenKeys}
        onToggleKey={onToggleKey}
        height={chartHeight}
        showLegend={!isMobile}
        xLabel={dateMode ? 'Date' : 'Time'}
        dateMode={dateMode}
        yDomain={startAtZero ? [0, 'auto'] : undefined}
      />
    </>
  );

  const sideBySide = !isTablet && hasChartData;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, border: `1px solid ${d.border}`, borderRadius: t.radius.md, position: 'relative' }}>
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: isTablet ? 'column' : 'row' }}>
        <div style={{ flex: (sideBySide && chartOpen) ? '2 1 0%' : '1 1 0%', minWidth: 0, minHeight: 0 }}>
          <VisualDesigner
            model={model} readOnly simulationResult={displayResult} scrubIndex={scrubIndex} showSparklines={showSparklines}
            replayTimeBadge={timeBadge}
          />
        </div>

        {/* Stacked fallback (<=1024px) — same shape as before this layout
            existed, including the maxWidth centering (still correct for a
            full-width-under-the-diagram chart). */}
        {hasChartData && isTablet && (
          <ResultsSection id="flow-replay-timeseries" label="Time series" defaultOpen={!isMobile}>
            <div style={{ maxWidth: '900px', margin: '0 auto', width: '100%' }}>
              {chartControls}
            </div>
          </ResultsSection>
        )}

        {/* Side-by-side column (>1024px) — collapsing it returns its width
            to the diagram (canvas div's flex ratio above), not just an idle
            column with an unused header. */}
        {sideBySide && (chartOpen ? (
          <div style={{ flex: '1 1 0%', minWidth: '280px', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'auto', borderLeft: `1px solid ${d.border}`, padding: t.space.md, boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm, flexShrink: 0 }}>
              <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, letterSpacing: '0.08em', color: d.accent, textTransform: 'uppercase' }}>Time series</span>
              <button
                onClick={() => setChartOpen(false)}
                aria-label="Collapse time series panel" title="Collapse time series panel"
                style={{ width: '32px', height: '32px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: '14px', cursor: 'pointer' }}
              >›</button>
            </div>
            {chartControls}
          </div>
        ) : (
          <div style={{ flex: '0 0 44px', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: t.space.sm, borderLeft: `1px solid ${d.border}` }}>
            <button
              onClick={() => setChartOpen(true)}
              aria-label="Show time series panel" title="Show time series"
              style={{ width: '44px', height: '44px', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: '15px', cursor: 'pointer' }}
            >‹</button>
          </div>
        ))}
      </div>
      <TimeScrubber
        result={displayResult} index={scrubIndex} onIndexChange={onScrubIndexChange}
        playing={playing} onPlayingChange={onPlayingChange}
        showSparklines={showSparklines} onShowSparklinesChange={onShowSparklinesChange}
      />
    </div>
  );
}
