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
// a floating time badge, a collapsible time-series chart that grows to the
// current scrub position, and a scrubber to step through the recorded run.
// See docs/decisions/ADR-010-canvas-replay.md.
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, border: `1px solid ${d.border}`, borderRadius: t.radius.md, position: 'relative' }}>
      <div style={{ flex: 1, minHeight: 0 }}>
        <VisualDesigner
          model={model} readOnly simulationResult={displayResult} scrubIndex={scrubIndex} showSparklines={showSparklines}
          replayTimeBadge={timeBadge}
        />
      </div>
      {hasChartData && (
        <ResultsSection id="flow-replay-timeseries" label="Time series" defaultOpen={!isMobile}>
          {/* Centered/width-capped like the Overlay view's chart, unlike the
              diagram above which genuinely wants full width — a full-bleed-
              width line chart doesn't read as well as one with margins. */}
          <div style={{ maxWidth: '900px', margin: '0 auto', width: '100%' }}>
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
              height={isMobile ? 160 : isTablet ? 220 : 280}
              showLegend={!isMobile}
              xLabel={dateMode ? 'Date' : 'Time'}
              dateMode={dateMode}
              yDomain={startAtZero ? [0, 'auto'] : undefined}
            />
          </div>
        </ResultsSection>
      )}
      <TimeScrubber
        result={displayResult} index={scrubIndex} onIndexChange={onScrubIndexChange}
        playing={playing} onPlayingChange={onPlayingChange}
        showSparklines={showSparklines} onShowSparklinesChange={onShowSparklinesChange}
      />
    </div>
  );
}
