import React, { useEffect, useRef } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Scrub through a completed run's recorded time steps. See
// docs/decisions/ADR-010-canvas-replay.md — playback only, no live
// streaming; this reads a result that's already fully computed.
export default function TimeScrubber({ result, index, onIndexChange, playing, onPlayingChange }) {
  const { C: d } = useTheme();
  const intervalRef = useRef(null);
  const stepsRecorded = result?.timeAxis?.length || 0;

  useEffect(() => {
    if (!playing || stepsRecorded === 0) return;
    intervalRef.current = setInterval(() => {
      onIndexChange(i => {
        const next = i + 1;
        if (next >= stepsRecorded) { onPlayingChange(false); return i; }
        return next;
      });
    }, 120);
    return () => clearInterval(intervalRef.current);
  }, [playing, stepsRecorded]); // eslint-disable-line

  if (stepsRecorded === 0) return null;

  const time = result.timeAxis[index] ?? 0;

  return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.md, padding: t.space.md, background: d.surfaceAlt, borderTop: `1px solid ${d.border}` } },
    React.createElement('button', {
      onClick: () => onPlayingChange(p => !p),
      style: { width: '36px', height: '36px', borderRadius: '50%', border: `1px solid ${d.border}`, background: 'none', color: d.text, cursor: 'pointer', fontSize: '13px', flexShrink: 0 },
    }, playing ? '⏸' : '▶'),
    React.createElement('input', {
      type: 'range', min: 0, max: stepsRecorded - 1, value: index,
      onChange: e => { onPlayingChange(false); onIndexChange(Number(e.target.value)); },
      style: { flex: 1 },
    }),
    React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted, minWidth: '110px', textAlign: 'right', flexShrink: 0 } },
      `t = ${Math.round(time * 1000) / 1000} (${index + 1}/${stepsRecorded})`),
  );
}
