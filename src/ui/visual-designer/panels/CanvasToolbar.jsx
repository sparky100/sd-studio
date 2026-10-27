import t from '../../shared/tokens.js';

// Horizontal row of canvas controls, anchored top-right — the View menu
// (ViewMenu.jsx) and, in Design, the Layout menu (LayoutMenu.jsx). Each child
// draws its own bordered/pill chrome — same visual treatment as React Flow's
// own zoom cluster — so this wrapper is just spacing, not another box around
// a box.
export default function CanvasToolbar({ children, compact = false }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? t.space.xs : t.space.sm,
      flexWrap: compact ? 'nowrap' : 'wrap', justifyContent: 'flex-end', ...(compact ? { maxWidth: '100%', minWidth: 0 } : null) }}>
      {children}
    </div>
  );
}
