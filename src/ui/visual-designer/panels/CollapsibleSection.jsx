import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Generic collapsible section used by the Model tab (RightPanel.jsx) — one
// visual pattern for Health/Coverage/Leverage points (and, later, Links/
// Loops/Patterns) instead of each section inventing its own header/collapse
// treatment. Typography matches InspectorPanel's own conventions (bold
// fontSize.sm title, xs badges) per the sprint's "restructure, not a
// restyle" rule — this is a new STRUCTURE (no section-list existed before),
// but not a new visual language.
//
// `badge` is optional: { text, tone } where tone is 'danger' | 'warning' |
// 'muted' — a token color name, not a raw hex, so this stays theme-safe.
// Uncontrolled (defaultOpen only) for now; Step 4 (per-view remembered
// open/closed state) can lift this to controlled open/onOpenChange without
// changing any call site that doesn't pass them.
const TONE_TOKEN = { danger: 'danger', warning: 'warning', muted: 'textMuted' };

export default function CollapsibleSection({ title, badge, defaultOpen = true, children }) {
  const { C: d } = useTheme();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const badgeColor = badge ? d[TONE_TOKEN[badge.tone] || 'textMuted'] : null;

  return (
    <div style={{ borderBottom: `1px solid ${d.border}` }}>
      <button
        onClick={() => setIsOpen(o => !o)}
        aria-expanded={isOpen}
        aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${title}`}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: t.space.xs,
          padding: `${t.space.sm} ${t.space.md}`, background: 'none', border: 'none',
          cursor: 'pointer', textAlign: 'left', font: 'inherit',
        }}
      >
        <span style={{ fontSize: '10px', color: d.textMuted, width: 10, flexShrink: 0 }}>{isOpen ? '▾' : '▸'}</span>
        <span style={{ flex: 1, minWidth: 0, fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, color: d.text }}>{title}</span>
        {badge && (
          <span style={{
            flexShrink: 0, padding: '1px 7px', borderRadius: t.radius.full, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold,
            background: badgeColor + '22', color: badgeColor, whiteSpace: 'nowrap',
          }}>{badge.text}</span>
        )}
      </button>
      {isOpen && <div style={{ padding: `0 ${t.space.md} ${t.space.md}` }}>{children}</div>}
    </div>
  );
}
