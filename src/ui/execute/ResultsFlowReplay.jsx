import VisualDesigner from '../visual-designer/VisualDesigner.jsx';
import TimeScrubber from './TimeScrubber.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The "Flow" results view — the model diagram in read-only replay mode, with
// a floating time badge and a scrubber to step through the recorded run. See
// docs/decisions/ADR-010-canvas-replay.md.
export default function ResultsFlowReplay({ model, displayResult, scrubIndex, onScrubIndexChange, playing, onPlayingChange, showSparklines, onShowSparklinesChange }) {
  const { C: d } = useTheme();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, border: `1px solid ${d.border}`, borderRadius: t.radius.md, position: 'relative' }}>
      <div style={{ flex: 1, minHeight: 0 }}>
        <VisualDesigner model={model} readOnly simulationResult={displayResult} scrubIndex={scrubIndex} showSparklines={showSparklines} />
      </div>
      {/* Floating time badge — top-left so it doesn't cover the canvas's top-right
          causal-links / loops overlay in read-only mode. */}
      {displayResult && (
        <div
          style={{
            position: 'absolute', top: '12px', left: '12px', right: 'auto', zIndex: 20,
            background: d.surfaceAlt, border: `1px solid ${d.accent}44`,
            borderRadius: t.radius.md, padding: '6px 14px',
            fontSize: '15px', fontWeight: 'bold', color: d.accent,
            fontFamily: t.fontMono, boxShadow: t.shadow.sm, pointerEvents: 'none',
          }}
        >{`t = ${Math.round((displayResult.timeAxis?.[scrubIndex] ?? 0) * 1000) / 1000}`}</div>
      )}
      <TimeScrubber
        result={displayResult} index={scrubIndex} onIndexChange={onScrubIndexChange}
        playing={playing} onPlayingChange={onPlayingChange}
        showSparklines={showSparklines} onShowSparklinesChange={onShowSparklinesChange}
      />
    </div>
  );
}
