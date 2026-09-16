import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Generic collapsible section used by the Model tab (RightPanel.jsx) — one
// visual pattern for Health/Coverage/Leverage points/Links/Loops instead of
// each section inventing its own header/collapse treatment. Typography
// matches InspectorPanel's own conventions (bold fontSize.sm title, xs
// badges) per the sprint's "restructure, not a restyle" rule — this is a
// new STRUCTURE (no section-list existed before), but not a new visual
// language.
//
// `badge` is optional: { text, tone } where tone is 'danger' | 'warning' |
// 'muted' — a token color name, not a raw hex, so this stays theme-safe.
//
// Uncontrolled by default (`defaultOpen` only, own local state) — every
// call site except Health stays exactly as before. Pass `open` +
// `onOpenChange` to make it controlled instead (Step 5: Health needs this
// so the model-health banner's "review in Model panel" link can force it
// open on demand — see ModelTab.jsx). `sectionRef` (optional) forwards a
// ref to the outer div, for the same "scroll this into view" need.
const TONE_TOKEN = { danger: 'danger', warning: 'warning', muted: 'textMuted' };

export default function CollapsibleSection({ title, badge, defaultOpen = true, open: controlledOpen, onOpenChange, sectionRef, children }) {
  const { C: d } = useTheme();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;
  const badgeColor = badge ? d[TONE_TOKEN[badge.tone] || 'textMuted'] : null;

  function toggle() {
    if (isControlled) onOpenChange?.(!isOpen);
    else setUncontrolledOpen(o => !o);
  }

  return (
    <div ref={sectionRef} style={{ borderBottom: `1px solid ${d.border}` }}>
      <button
        onClick={toggle}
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
