import { useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

export default function ResultsSection({ id, label, badge, defaultOpen = true, children }) {
  const { C: d } = useTheme();
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md, overflow: 'hidden' }}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={`results-section-${id}`}
        onClick={() => setIsOpen(v => !v)}
        style={{
          width: '100%',
          display: 'flex', alignItems: 'center', gap: t.space.sm,
          padding: `${t.space.sm} ${t.space.md}`,
          background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{
          fontSize: '9px', color: d.textMuted, lineHeight: 1,
          transition: 'transform 160ms ease',
          transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
        }}>▶</span>
        <span style={{ flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, letterSpacing: '0.08em', color: d.accent, textTransform: 'uppercase' }}>{label}</span>
        {badge != null && badge > 0 && (
          <span style={{
            fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold,
            color: d.textMuted, background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.full,
            padding: '1px 7px',
          }}>{badge}</span>
        )}
      </button>
      {isOpen && (
        <div id={`results-section-${id}`} style={{ padding: `0 ${t.space.md} ${t.space.md}` }}>
          {children}
        </div>
      )}
    </div>
  );
}
