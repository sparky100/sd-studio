import { useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// fill: opt-in, default false -- makes this section stretch to fill its
// flex parent's remaining height instead of sizing to its own content
// (both wrapper divs become flex columns with flex:1/minHeight:0), and
// forces it permanently open (no collapse toggle, no chevron) so a canvas
// living inside can never be idly hidden by clicking the header -- the
// Design tab's canvas has no equivalent collapse affordance, so this
// matches that rather than introducing a new footgun. Every other section
// (fill omitted/false) is completely unaffected -- no new styles, same
// collapsible behavior as before. See ExecutePanel.jsx's "Results" section
// (fill={view === 'Flow'}) for the one call site that uses this.
export default function ResultsSection({ id, label, badge, defaultOpen = true, fill = false, children }) {
  const { C: d } = useTheme();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const open = fill ? true : isOpen;

  return (
    <div style={{
      background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md, overflow: 'hidden',
      // Non-fill sections must never be silently squashed below their own
      // content's height by a flex ancestor running short on room (that's
      // exactly what let a fixed-pixel-height chart overflow/overlap
      // whatever was above it — see ResultsFlowReplay.jsx's stacked
      // fallback). fill sections deliberately keep the default shrink
      // behavior (flex:1 already implies flex-shrink:1) since that's what
      // lets the canvas shrink to fit a tight window.
      ...(fill ? { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } : { flexShrink: 0 }),
    }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`results-section-${id}`}
        onClick={fill ? undefined : () => setIsOpen(v => !v)}
        style={{
          width: '100%',
          display: 'flex', alignItems: 'center', gap: t.space.sm,
          padding: `${t.space.sm} ${t.space.md}`,
          background: 'none', border: 'none', cursor: fill ? 'default' : 'pointer', textAlign: 'left',
          flexShrink: 0,
        }}
      >
        {!fill && (
          <span style={{
            fontSize: '9px', color: d.textMuted, lineHeight: 1,
            transition: 'transform 160ms ease',
            transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
          }}>▶</span>
        )}
        <span style={{ flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, letterSpacing: '0.08em', color: d.accent, textTransform: 'uppercase' }}>{label}</span>
        {badge != null && badge > 0 && (
          <span style={{
            fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold,
            color: d.textMuted, background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.full,
            padding: '1px 7px',
          }}>{badge}</span>
        )}
      </button>
      {open && (
        <div
          id={`results-section-${id}`}
          style={{
            padding: `0 ${t.space.md} ${t.space.md}`,
            ...(fill ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } : {}),
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
