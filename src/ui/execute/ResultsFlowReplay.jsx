import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import VisualDesigner from '../visual-designer/VisualDesigner.jsx';
import TimeScrubber from './TimeScrubber.jsx';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import ResultsSection from './ResultsSection.jsx';
import ResultsTable from './ResultsTable.jsx';
import { normalizeOverlayData } from './ResultsOverlayChart.jsx';
import { lineStyle } from './resultsSeries.js';
import { stableSeriesColor } from '../shared/charts/seriesColor.js';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import TimeAxisToggle from '../shared/charts/TimeAxisToggle.jsx';
import { formatDateTick } from '../shared/charts/formatValue.js';

const CHART_WIDTH_MIN = 280; // legibility floor for the legend/axis labels
const CHART_WIDTH_MAX = 700; // don't let it swallow the canvas
const CHART_WIDTH_DEFAULT = 420; // roughly the ~1/3 split this layout started at

const SPLIT_MIN = 15; // % — floor for either the chart or table half
const SPLIT_MAX = 85;
const SPLIT_DEFAULT = 50; // "50/50" default requested for the chart/table split

// The "Diagram" results view (UX-11; internal id still 'Flow', see
// RunControls.jsx/ResultsSummaryPanel.jsx's VIEW_LABELS) — the model
// diagram in read-only replay mode, with
// a floating time badge, a collapsible/resizable time-series chart, and a
// scrubber to step through the recorded run. See
// docs/decisions/ADR-010-canvas-replay.md.
//
// Layout: on desktop (>1024px, !isTablet) the diagram and chart sit
// side-by-side so they never compete for the same vertical space —
// collapsing the chart column lets the diagram reclaim that width, and
// dragging its left edge resizes it (same drag/keyboard/localStorage-
// persistence pattern as VisualDesigner.jsx's Variable Explorer panel,
// mirrored — not reused directly, since that one's handle sits on its
// panel's right edge and grows on rightward drag; this one's is on the
// left and grows on leftward drag). Below 1024px there isn't room for a
// legible chart column, so it falls back to the diagram full-width with
// the chart stacked underneath. TimeScrubber always spans full width
// under both, driving whichever layout is showing.
export default function ResultsFlowReplay({
  model, displayResult, scrubIndex, onScrubIndexChange, playing, onPlayingChange,
  showSparklines, onShowSparklinesChange,
  seriesList, chartData, hiddenKeys, onToggleKey,
  zenMode, onZenModeChange,
  dateMode: dateModeProp, canToggleTimeAxis, onTimeAxisModeChange,
}) {
  const { C: d, resolvedThemeId } = useTheme();
  // UX-39: same stable-by-position colour scheme as ResultsOverlayChart's
  // Overlay view (this is effectively a second Overlay-style chart, just
  // scrub-limited) — not required for cross-view consistency here (this
  // component has no SeriesSelectList alongside it) but for the same
  // simultaneous-visible-lines collision risk the review flagged.
  const chartPalette = resolvedThemeId === 'light' ? t.chartColorsLight : t.chartColors;
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const isTablet = useMediaQuery(`(max-width: ${t.breakpoints.tablet}px)`);
  const [normalized, setNormalized] = useState(false);
  const [startAtZero, setStartAtZero] = useState(false);
  // Side-by-side column only — mirrors VariableExplorer.jsx's collapsed/
  // onCollapsedChange naming convention (not its position:absolute
  // positioning, which doesn't apply to a real flex sibling like this).
  const [chartOpen, setChartOpen] = useState(true);
  const [chartWidth, setChartWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('sd.flowChartWidth'));
      if (saved >= CHART_WIDTH_MIN && saved <= CHART_WIDTH_MAX) return saved;
    } catch { /* ignore */ }
    return CHART_WIDTH_DEFAULT;
  });
  // Vertical split between the graph and the table underneath it, in the
  // side-by-side column only (see sideBySideSplit below for why the
  // stacked fallback doesn't get this) — a % of the column's own height,
  // not a pixel value like chartWidth above, since the column's height
  // itself varies with the viewport and this needs to scale with it.
  const [chartSplitPercent, setChartSplitPercent] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('sd.flowChartSplit'));
      if (saved >= SPLIT_MIN && saved <= SPLIT_MAX) return saved;
    } catch { /* ignore */ }
    return SPLIT_DEFAULT;
  });

  const hasChartData = (chartData?.length ?? 0) > 0;
  // The shared ExecutePanel/ResultsSummaryPanel axis toggle owns the user's
  // choice; this component only falls back to deriving it from chartData's
  // own row shape when used standalone. Reading the actual rows is the right
  // fallback source either way — buildRow in chartRow.js only adds `date`
  // when there's a usable calendar config, so chartData reflects whichever
  // call site's experiment config produced it (ExecutePanel's live model vs
  // ResultsSummaryPanel's run snapshot).
  const dateMode = dateModeProp !== undefined
    ? dateModeProp
    : hasChartData && chartData[0].date !== undefined;

  // The replay time badge shows the calendar date alongside simulation time
  // whenever the chart is actually plotting dates — read from the row the
  // scrub position currently points at (chartData's own `date` field, the
  // same epoch-ms the chart's x-axis uses), never recomputed from the model,
  // so the badge can never disagree with the axis it sits next to.
  const timeBadge = displayResult
    ? `t = ${Math.round((displayResult.timeAxis?.[scrubIndex] ?? 0) * 1000) / 1000}${dateMode && hasChartData ? ` · ${formatDateTick(chartData[Math.min(scrubIndex, chartData.length - 1)].date, model?.experimentDefaults?.timeUnit)}` : ''}`
    : null;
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
    .map(s => ({ key: s.key, label: s.label, unit: normalized ? '%' : s.unit, color: stableSeriesColor(s.key, seriesList, chartPalette), ...lineStyle(s.id, model) }));

  // The table under the graph shows the same "revealed so far" window as
  // the chart above it — sliced by the same scrubIndex — rather than the
  // whole run, so scrubbing back doesn't leave the table showing rows the
  // chart hasn't reached yet. Built from displayResult (ResultsTable's own
  // expected shape) rather than chartData/revealedData, which are already
  // reshaped for Recharts and drop information (e.g. per-element series)
  // ResultsTable's column-expansion needs.
  const revealedResult = useMemo(() => {
    if (!displayResult?.timeAxis?.length) return displayResult;
    const idx = Math.min(scrubIndex, displayResult.timeAxis.length - 1);
    if (idx >= displayResult.timeAxis.length - 1) return displayResult;
    const timeAxis = displayResult.timeAxis.slice(0, idx + 1);
    const timeSeries = Object.fromEntries(
      Object.entries(displayResult.timeSeries || {}).map(([k, arr]) => [k, arr.slice(0, idx + 1)])
    );
    return { ...displayResult, timeAxis, timeSeries };
  }, [displayResult, scrubIndex]);

  // Full vertical room in the side-by-side column vs. squeezed alongside
  // the diagram + scrubber in the stacked fallback — same Legend height:64
  // scroll-cap (ResultsChart.jsx) handles a long series list either way.
  const chartHeight = isTablet ? (isMobile ? 160 : 220) : 360;
  const toggleButtonsRow = (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: t.space.xs, marginBottom: t.space.xs }}>
      {canToggleTimeAxis && (
        <TimeAxisToggle dateMode={dateMode} onChange={v => onTimeAxisModeChange?.(v)} />
      )}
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
  );
  // Stacked fallback (tablet/mobile) — table sits below the chart at its
  // own natural height (ResultsTable's own 360px cap), not split/resizable:
  // this renders inside ordinary document flow (ResultsSection's
  // collapsible body), which has no bounded height to divide proportionally
  // the way the side-by-side column below does.
  const chartControls = (
    <>
      {toggleButtonsRow}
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
        timeUnit={model?.experimentDefaults?.timeUnit}
        yDomain={startAtZero ? [0, 'auto'] : undefined}
      />
      <div style={{ marginTop: t.space.md }}>
        <ResultsTable result={revealedResult} model={model} hiddenKeys={hiddenKeys} />
      </div>
    </>
  );

  const sideBySide = !isTablet && hasChartData;

  // Drag-to-resize the chart column — same window-pointer-listener pattern
  // as VisualDesigner.jsx's onExplorerResizeMove/End/Start (see its own
  // comment for why onResizeMove/End are useCallback'd with an empty dep
  // array: unmounting mid-drag after any re-render must remove the SAME
  // listener identity that was actually attached, or it leaks on window
  // forever). Sign is inverted vs. that panel's: this handle sits on the
  // chart column's LEFT edge, so dragging LEFT (decreasing clientX) grows
  // the column.
  const chartResizeRef = useRef(null); // { startX, startWidth }
  const onChartResizeMove = useCallback((e) => {
    const r = chartResizeRef.current;
    if (!r) return;
    const next = Math.min(CHART_WIDTH_MAX, Math.max(CHART_WIDTH_MIN, r.startWidth - (e.clientX - r.startX)));
    setChartWidth(next);
  }, []);
  const onChartResizeEnd = useCallback(() => {
    if (!chartResizeRef.current) return;
    chartResizeRef.current = null;
    window.removeEventListener('pointermove', onChartResizeMove);
    window.removeEventListener('pointerup', onChartResizeEnd);
    window.removeEventListener('pointercancel', onChartResizeEnd);
    setChartWidth(w => { try { localStorage.setItem('sd.flowChartWidth', String(w)); } catch { /* ignore */ } return w; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function onChartResizeStart(e) {
    e.preventDefault();
    chartResizeRef.current = { startX: e.clientX, startWidth: chartWidth };
    window.addEventListener('pointermove', onChartResizeMove);
    window.addEventListener('pointerup', onChartResizeEnd);
    window.addEventListener('pointercancel', onChartResizeEnd);
  }
  // Unmount-safety net — same rationale as VisualDesigner.jsx's equivalent.
  useEffect(() => () => {
    window.removeEventListener('pointermove', onChartResizeMove);
    window.removeEventListener('pointerup', onChartResizeEnd);
    window.removeEventListener('pointercancel', onChartResizeEnd);
  }, [onChartResizeMove, onChartResizeEnd]);

  // Escape exits zen mode — only listens while it's actually active, and
  // cleans up on toggle-off/unmount, mirroring VisualDesigner.jsx's own
  // active-only listener pattern elsewhere in this feature.
  useEffect(() => {
    if (!zenMode) return;
    function onKey(e) { if (e.key === 'Escape') onZenModeChange?.(false); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zenMode, onZenModeChange]);
  function onChartResizeKeyDown(e) {
    // Mirrors the drag direction: Left grows, Right shrinks.
    if (e.key === 'ArrowLeft') { e.preventDefault(); adjustChartWidth(20); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); adjustChartWidth(-20); }
  }
  function adjustChartWidth(delta) {
    setChartWidth(w => {
      const next = Math.min(CHART_WIDTH_MAX, Math.max(CHART_WIDTH_MIN, w + delta));
      try { localStorage.setItem('sd.flowChartWidth', String(next)); } catch { /* ignore */ }
      return next;
    });
  }

  // Drag-to-resize the chart/table vertical split, side-by-side column
  // only — same pointer-listener/cleanup/clamping shape as the chart-width
  // resize above, just measuring clientY against the split area's own
  // height (captured once at drag start via splitAreaRef) instead of a
  // fixed pixel delta, since the split is a %, not a px value.
  const splitAreaRef = useRef(null);
  const splitResizeRef = useRef(null); // { startY, startPercent, areaHeight }
  const onSplitResizeMove = useCallback((e) => {
    const r = splitResizeRef.current;
    if (!r || !r.areaHeight) return;
    const deltaPercent = ((e.clientY - r.startY) / r.areaHeight) * 100;
    const next = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, r.startPercent + deltaPercent));
    setChartSplitPercent(next);
  }, []);
  const onSplitResizeEnd = useCallback(() => {
    if (!splitResizeRef.current) return;
    splitResizeRef.current = null;
    window.removeEventListener('pointermove', onSplitResizeMove);
    window.removeEventListener('pointerup', onSplitResizeEnd);
    window.removeEventListener('pointercancel', onSplitResizeEnd);
    setChartSplitPercent(p => { try { localStorage.setItem('sd.flowChartSplit', String(p)); } catch { /* ignore */ } return p; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function onSplitResizeStart(e) {
    e.preventDefault();
    const areaHeight = splitAreaRef.current?.getBoundingClientRect().height || 0;
    splitResizeRef.current = { startY: e.clientY, startPercent: chartSplitPercent, areaHeight };
    window.addEventListener('pointermove', onSplitResizeMove);
    window.addEventListener('pointerup', onSplitResizeEnd);
    window.addEventListener('pointercancel', onSplitResizeEnd);
  }
  useEffect(() => () => {
    window.removeEventListener('pointermove', onSplitResizeMove);
    window.removeEventListener('pointerup', onSplitResizeEnd);
    window.removeEventListener('pointercancel', onSplitResizeEnd);
  }, [onSplitResizeMove, onSplitResizeEnd]);
  function onSplitResizeKeyDown(e) {
    if (e.key === 'ArrowUp') { e.preventDefault(); adjustChartSplit(-5); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); adjustChartSplit(5); }
  }
  function adjustChartSplit(delta) {
    setChartSplitPercent(p => {
      const next = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, p + delta));
      try { localStorage.setItem('sd.flowChartSplit', String(next)); } catch { /* ignore */ }
      return next;
    });
  }

  // Side-by-side column only: chart (top) and table (bottom) split by
  // chartSplitPercent (default 50/50), draggable via the handle between
  // them (or ↑ ↓ once focused). height="100%" on ResultsChart (rather than
  // the stacked fallback's fixed chartHeight px) lets it fill whatever
  // share of the column the split gives it — the split area itself is a
  // real flex:1/minHeight:0 column with a bounded height (this whole
  // component's root resolves height:'100%' against its own ancestor), so
  // percentage sizing has something concrete to resolve against.
  const sideBySideChartAndTable = (
    <div ref={splitAreaRef} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {toggleButtonsRow}
      <div style={{ flex: `0 0 ${chartSplitPercent}%`, minHeight: 0 }}>
        <ResultsChart
          mode="overlay"
          data={revealedData}
          series={series}
          xDomain={xDomain}
          cursorX={cursorX}
          hiddenKeys={hiddenKeys}
          onToggleKey={onToggleKey}
          height="100%"
          showLegend={!isMobile}
          xLabel={dateMode ? 'Date' : 'Time'}
          dateMode={dateMode}
          timeUnit={model?.experimentDefaults?.timeUnit}
          yDomain={startAtZero ? [0, 'auto'] : undefined}
        />
      </div>
      <div
        onPointerDown={onSplitResizeStart}
        onKeyDown={onSplitResizeKeyDown}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize chart/table split"
        tabIndex={0}
        title="Drag to resize (or use ↑ ↓)"
        style={{ height: '10px', margin: `${t.space.xs} 0`, cursor: 'row-resize', flexShrink: 0, position: 'relative', touchAction: 'none' }}
      >
        <div style={{ position: 'absolute', top: '4px', left: 0, right: 0, height: '1px', background: d.border }} />
      </div>
      <div style={{ flex: '1 1 0%', minHeight: 0, overflow: 'auto' }}>
        <ResultsTable result={revealedResult} model={model} hiddenKeys={hiddenKeys} />
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, border: `1px solid ${d.border}`, borderRadius: t.radius.md, position: 'relative' }}>
      <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: isTablet ? 'column' : 'row' }}>
        {/* flex:'1 1 0%' always — in row mode the chart column (open or
            collapsed) carves out its own fixed pixel width via its own
            flex-basis below, so the canvas just takes whatever's left; in
            column mode (isTablet) this is the only row-mode-agnostic value
            that still behaves exactly like the original flex:1 did. */}
        <div style={{ flex: '1 1 0%', minWidth: 0, minHeight: 0, position: 'relative' }}>
          <VisualDesigner
            model={model} readOnly simulationResult={displayResult} scrubIndex={scrubIndex} showSparklines={showSparklines}
            replayTimeBadge={timeBadge}
          />
          {/* Zen mode toggle — bottom-right of the canvas is the one corner
              not already claimed by VariableExplorer's collapse icon
              (top-left) or the Causal Links/Loops panel (top-right), and
              sitting just above TimeScrubber (a sibling outside this canvas
              wrapper, so it can never overlap it). Gated on !isMobile:
              mobile already falls back to a stacked layout and has no
              physical Escape key, so a single small tap target is a worse
              trade there than the space it'd reclaim. onZenModeChange is
              optional so this component still works standalone (e.g. in
              isolation tests) without it. */}
          {!isMobile && onZenModeChange && (
            <button
              onClick={() => onZenModeChange(!zenMode)}
              aria-pressed={zenMode}
              aria-label={zenMode ? 'Exit zen mode' : 'Enter zen mode — hide all chrome'}
              title={zenMode ? 'Exit zen mode (Esc)' : 'Zen mode — hide all chrome'}
              style={{
                position: 'absolute', right: '12px', bottom: '12px', zIndex: 10,
                width: '44px', height: '44px', background: d.surfaceAlt, border: `1px solid ${d.border}`,
                borderRadius: t.radius.md, color: d.textMuted, fontSize: '18px', cursor: 'pointer',
                boxShadow: t.shadow.sm,
              }}
            >{zenMode ? '✕' : '⛶'}</button>
          )}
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
            to the diagram; dragging its left edge (or ← →  once focused)
            resizes it between CHART_WIDTH_MIN/MAX, persisted across
            sessions. */}
        {sideBySide && (chartOpen ? (
          <div style={{ flex: `0 0 ${chartWidth}px`, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'auto', borderLeft: `1px solid ${d.border}`, padding: t.space.md, boxSizing: 'border-box', position: 'relative' }}>
            <div
              onPointerDown={onChartResizeStart}
              onKeyDown={onChartResizeKeyDown}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize time series panel"
              tabIndex={0}
              title="Drag to resize (or use ← →)"
              // Invisible hit target (the seam is the column's own border,
              // same convention as VariableExplorer.jsx's handle) widened
              // for touch.
              style={{ position: 'absolute', left: '-2px', top: 0, bottom: 0, width: '10px', cursor: 'col-resize', zIndex: 5, touchAction: 'none' }}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm, flexShrink: 0 }}>
              <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, letterSpacing: '0.08em', color: d.accent, textTransform: 'uppercase' }}>Time series</span>
              <button
                onClick={() => setChartOpen(false)}
                aria-label="Collapse time series panel" title="Collapse time series panel"
                style={{ width: '32px', height: '32px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: '14px', cursor: 'pointer' }}
              >›</button>
            </div>
            {sideBySideChartAndTable}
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
