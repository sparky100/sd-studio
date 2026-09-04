import { useState, useEffect, useRef } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { IconSkipStart, IconSkipBack, IconPlay, IconPause, IconSkipForward } from '../shared/Icon.jsx';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';

// Scrub through a completed run's recorded time steps. See
// docs/decisions/ADR-010-canvas-replay.md — playback only, no live
// streaming; this reads a result that's already fully computed.
export default function TimeScrubber({ result, index, onIndexChange, playing, onPlayingChange, showSparklines = false, onShowSparklinesChange }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const [speed, setSpeed] = useState(1);
  const intervalRef = useRef(null);
  const stepsRecorded = result?.timeAxis?.length || 0;

  useEffect(() => {
    if (!playing || stepsRecorded === 0) return;
    const delay = Math.max(20, 120 / speed);
    intervalRef.current = setInterval(() => {
      onIndexChange(i => {
        const next = i + 1;
        if (next >= stepsRecorded) { onPlayingChange(false); return i; }
        return next;
      });
    }, delay);
    return () => clearInterval(intervalRef.current);
  }, [playing, stepsRecorded, speed]); // eslint-disable-line

  if (stepsRecorded === 0) return null;

  const time = result.timeAxis[index] ?? 0;

  const btnStyle = {
    width: isMobile ? '32px' : '36px', height: isMobile ? '32px' : '36px', borderRadius: '50%',
    border: `1px solid ${d.border}`, background: 'none', color: d.text,
    cursor: 'pointer', fontSize: '11px', flexShrink: 0, display: 'flex',
    alignItems: 'center', justifyContent: 'center',
  };

  const controls = [
    // Rewind to start
    <button key="rew" onClick={() => { onPlayingChange(false); onIndexChange(0); }} title="Rewind to start" aria-label="Rewind to start" style={btnStyle}><IconSkipStart size={14} /></button>,
    // Step back
    <button key="bck" onClick={() => { onPlayingChange(false); onIndexChange(i => Math.max(0, i - 1)); }} title="Step back" aria-label="Step back" style={btnStyle}><IconSkipBack size={14} /></button>,
    // Play / Pause
    <button key="play" onClick={() => onPlayingChange(p => !p)} title={playing ? 'Pause' : 'Play'} aria-label={playing ? 'Pause' : 'Play'} style={btnStyle}>{playing ? <IconPause size={14} /> : <IconPlay size={14} />}</button>,
    // Step forward
    <button key="fwd" onClick={() => { onPlayingChange(false); onIndexChange(i => Math.min(stepsRecorded - 1, i + 1)); }} title="Step forward" aria-label="Step forward" style={btnStyle}><IconSkipForward size={14} /></button>,
  ];

  const scrub = (
    <input
      key="scrub" type="range" min={0} max={stepsRecorded - 1} value={index}
      onChange={e => { onPlayingChange(false); onIndexChange(Number(e.target.value)); }}
      aria-label="Time step"
      style={{ flex: 1, minWidth: '60px' }}
    />
  );

  const speedControl = (
    <div key="speed" style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
      <span style={{ fontSize: '10px', color: d.textMuted, minWidth: '24px', textAlign: 'right' }}>{`${speed.toFixed(1)}×`}</span>
      <input
        type="range" min={0.1} max={5} step={0.1} value={speed}
        onChange={e => setSpeed(Number(e.target.value))}
        title="Playback speed"
        aria-label="Playback speed"
        style={{ width: '60px' }}
      />
    </div>
  );

  const sparklinesToggle = onShowSparklinesChange && (
    <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', flexShrink: 0, fontSize: '10px', color: d.textMuted }}>
      <input type="checkbox" checked={showSparklines} onChange={e => onShowSparklinesChange(e.target.checked)} />
      Sparklines
    </label>
  );

  // UX-31/CR-41: one-line legend for StockNode.jsx's replay "heat" border
  // (the color, not the tank-fill height, is otherwise unexplained
  // anywhere) — full explanation lives in the title tooltip, the visible
  // text stays short enough not to fight the rest of this already-dense
  // bar for room. Hidden on mobile: TimeScrubber's own layout comment below
  // already worries about vertical space there, and this is the least
  // essential item on the bar.
  const heatLegend = !isMobile && (
    <span
      title="Node border color shows how close each stock's current value is to this run's own min/max for it."
      style={{ fontSize: '10px', color: d.textMuted, flexShrink: 0, whiteSpace: 'nowrap' }}
    >border = min/max</span>
  );

  // Build rows based on screen size
  let rows;
  if (isMobile) {
    // Row 1: buttons + scrub slider
    // Row 2: speed + sparklines + time
    rows = [
      <div key="r1" style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, width: '100%' }}>
        {controls}
        {scrub}
      </div>,
      <div key="r2" style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, width: '100%', justifyContent: 'space-between' }}>
        {speedControl}
        {sparklinesToggle}
        <span style={{ fontSize: '10px', color: d.textMuted, flexShrink: 0, minWidth: '70px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{`t=${formatDisplayNumber(time)}`}</span>
      </div>,
    ];
  } else {
    // Desktop: single row
    rows = (
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, width: '100%' }}>
        {controls}
        {scrub}
        {speedControl}
        {sparklinesToggle}
        {heatLegend}
        <span style={{ fontSize: '10px', color: d.textMuted, minWidth: '100px', textAlign: 'right', flexShrink: 0 }}>
          {`t = ${formatDisplayNumber(time)} (${index + 1}/${stepsRecorded})`}
        </span>
      </div>
    );
  }

  return (
    // flexShrink:0 — defensive: as a flex child of ResultsFlowReplay.jsx's
    // outer column, this must never be compressed below its natural height
    // by a too-short ancestor (the same bug class that let the time-series
    // chart overflow/overlap the diagram — see ResultsSection.jsx's own
    // flexShrink:0 fix).
    //
    // position:'sticky' + bottom:0 — in the stacked mobile/tablet layout,
    // ExecutePanel.jsx's root is itself the scroll container (regular
    // document scroll, by design — see its own comment) and the canvas
    // above this has no fixed height, so on a model with more than a
    // handful of nodes this bar could sit far below the fold. Worse, a
    // touch drag anywhere over the ReactFlow canvas pans the diagram
    // instead of scrolling the page, so on a phone — where the canvas
    // fills nearly the whole screen — there's often no visible strip left
    // to swipe from to reach these controls at all (reported: "the
    // controls aren't visible on mobile"). Sticky keeps this bar pinned to
    // the bottom of the viewport regardless of how tall the canvas above
    // it renders. A no-op in the side-by-side desktop layout, where
    // ExecutePanel's root doesn't scroll and this is already the natural
    // bottom of a viewport-height flex column. zIndex matches the replay
    // time badge's overlay level (VisualDesigner.jsx) so this reliably
    // paints above the canvas's own transformed pan/zoom layers as it
    // scrolls underneath.
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? t.space.xs : 0, padding: t.space.md, background: d.surfaceAlt, borderTop: `2px solid ${d.accent}44`, boxShadow: `0 -2px 8px ${d.border}44`, flexShrink: 0, position: 'sticky', bottom: 0, zIndex: 20 }}>
      {rows}
    </div>
  );
}
