import t from '../../shared/tokens.js';

// Horizontal row of canvas view controls, anchored top-right (a sibling of
// the top-right overlay stack's flex column, not part of it) — the
// Design/Stocks & Flows view switcher and the Sub-models dropdown today;
// Step 4 (Design-panel-consolidation sprint) adds a Loop labels toggle and
// a Causal links overlay toggle to this same row. Each child (ViewSwitcher,
// SubModelsDropdown, …) already draws its own bordered/pill chrome — same
// visual treatment as React Flow's own zoom cluster — so this wrapper is
// just spacing, not another box around a box.
export default function CanvasToolbar({ children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {children}
    </div>
  );
}
