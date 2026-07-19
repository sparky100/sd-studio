import React, { useState, useEffect, useRef } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';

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
    React.createElement('button', {
      key: 'rew', onClick: () => { onPlayingChange(false); onIndexChange(0); },
      title: 'Rewind to start', style: btnStyle,
    }, '⏮'),
    // Step back
    React.createElement('button', {
      key: 'bck', onClick: () => { onPlayingChange(false); onIndexChange(i => Math.max(0, i - 1)); },
      title: 'Step back', style: btnStyle,
    }, '⏪'),
    // Play / Pause
    React.createElement('button', {
      key: 'play', onClick: () => onPlayingChange(p => !p),
      title: playing ? 'Pause' : 'Play', style: btnStyle,
    }, playing ? '⏸' : '▶'),
    // Step forward
    React.createElement('button', {
      key: 'fwd', onClick: () => { onPlayingChange(false); onIndexChange(i => Math.min(stepsRecorded - 1, i + 1)); },
      title: 'Step forward', style: btnStyle,
    }, '⏩'),
  ];

  const scrub = React.createElement('input', {
    key: 'scrub', type: 'range', min: 0, max: stepsRecorded - 1, value: index,
    onChange: e => { onPlayingChange(false); onIndexChange(Number(e.target.value)); },
    style: { flex: 1, minWidth: '60px' },
  });

  const speedControl = React.createElement('div', { key: 'speed', style: { display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 } },
    React.createElement('span', { style: { fontSize: '10px', color: d.textMuted, minWidth: '24px', textAlign: 'right' } }, `${speed.toFixed(1)}×`),
    React.createElement('input', {
      type: 'range', min: 0.1, max: 5, step: 0.1, value: speed,
      onChange: e => setSpeed(Number(e.target.value)),
      title: 'Playback speed',
      style: { width: '60px' },
    }),
  );

  // Build rows based on screen size
  let rows;
  if (isMobile) {
    // Row 1: buttons + scrub slider
    // Row 2: speed + sparklines + time
    rows = [
      React.createElement('div', { key: 'r1', style: { display: 'flex', alignItems: 'center', gap: t.space.xs, width: '100%' } },
        ...controls,
        scrub,
      ),
      React.createElement('div', { key: 'r2', style: { display: 'flex', alignItems: 'center', gap: t.space.sm, width: '100%', justifyContent: 'space-between' } },
        speedControl,
        onShowSparklinesChange && React.createElement('label', {
          style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', flexShrink: 0, fontSize: '10px', color: d.textMuted },
        },
          React.createElement('input', {
            type: 'checkbox', checked: showSparklines, onChange: e => onShowSparklinesChange(e.target.checked),
          }),
          'Sparklines',
        ),
        React.createElement('span', { style: { fontSize: '10px', color: d.textMuted, flexShrink: 0 } },
          `t=${Math.round(time * 1000) / 1000}`),
      ),
    ];
  } else {
    // Desktop: single row
    rows = React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, width: '100%' } },
      ...controls,
      scrub,
      speedControl,
      onShowSparklinesChange && React.createElement('label', {
        style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', flexShrink: 0, fontSize: '10px', color: d.textMuted },
      },
        React.createElement('input', {
          type: 'checkbox', checked: showSparklines, onChange: e => onShowSparklinesChange(e.target.checked),
        }),
        'Sparklines',
      ),
      React.createElement('span', { style: { fontSize: '10px', color: d.textMuted, minWidth: '100px', textAlign: 'right', flexShrink: 0 } },
        `t = ${Math.round(time * 1000) / 1000} (${index + 1}/${stepsRecorded})`),
    );
  }

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: isMobile ? t.space.xs : 0, padding: t.space.md, background: d.surfaceAlt, borderTop: `2px solid ${d.accent}44`, boxShadow: `0 -2px 8px ${d.border}44` } },
    rows,
  );
}
