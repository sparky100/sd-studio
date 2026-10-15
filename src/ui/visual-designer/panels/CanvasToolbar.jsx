import t from '../../shared/tokens.js';

// Horizontal row of canvas controls, anchored top-right — the View menu
// (ViewMenu.jsx) and, in Design, the Layout menu (LayoutMenu.jsx). Each child
// draws its own bordered/pill chrome — same visual treatment as React Flow's
// own zoom cluster — so this wrapper is just spacing, not another box around
// a box.
export default function CanvasToolbar({ children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {children}
    </div>
  );
}
