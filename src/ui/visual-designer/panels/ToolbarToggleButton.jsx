import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Generic pressed/unpressed pill button for CanvasToolbar.jsx — same visual
// treatment as SubModelsDropdown's own trigger button (border+background
// swap for the active state), reused here so the toolbar's Causal links and
// Loop labels toggles (Step 4, design-panel-consolidation sprint) don't
// each reinvent that styling. A plain toggle button (aria-pressed), not a
// checkbox — matches ViewSwitcher's segmented-button idiom, since this
// lives in the same toolbar row.
export default function ToolbarToggleButton({ pressed, onClick, icon, label, badge, title }) {
  const { C: d } = useTheme();
  return (
    <button
      onClick={onClick}
      title={title || label} aria-label={title || label} aria-pressed={pressed}
      style={{
        display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', minHeight: '36px',
        background: pressed ? d.surfaceHover : d.surfaceAlt,
        border: `1px solid ${pressed ? d.accent : d.border}`, borderRadius: t.radius.md,
        color: pressed ? d.accent : d.textMuted, cursor: 'pointer', boxShadow: t.shadow.sm,
        fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, flexShrink: 0,
      }}
    >
      {icon}
      <span>{label}</span>
      {badge != null && (
        <span style={{ padding: '1px 6px', borderRadius: t.radius.full, background: (pressed ? d.accent : d.textMuted) + '33', color: d.text, fontWeight: t.fontWeight.bold }}>{badge}</span>
      )}
    </button>
  );
}
