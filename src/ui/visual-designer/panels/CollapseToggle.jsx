import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Small square icon button that collapses/expands a panel — used at the
// left end of RightPanel.jsx's own tab row (collapse) and at the top of
// RightPanelRail.jsx (expand back). Moved out of VisualDesigner.jsx (Step 3
// of the Design-panel-consolidation sprint), which used to render this
// itself as a separate floating element pinned over the canvas; now it's
// part of the right panel's own chrome instead.
export default function CollapseToggle({ open, onClick, label, icon }) {
  const { C: d } = useTheme();
  return (
    <button
      onClick={onClick} title={label} aria-label={label} aria-expanded={open}
      style={{
        width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        color: d.textMuted, fontSize: '15px', cursor: 'pointer', boxShadow: t.shadow.sm, flexShrink: 0,
        pointerEvents: 'auto',
      }}
    >{icon}</button>
  );
}
