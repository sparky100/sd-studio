import { useState } from 'react';
import t from '../../shared/tokens.js';

// A function (not a module-scope constant) because sd* node colors are
// theme-dependent — see docs/decisions and ThemeContext.jsx's sdNodeColors.
export function paletteItems(d) {
  return [
    { kind: 'stock',         label: 'Stock',          icon: '▭',  color: d.sdStock.border,    hint: 'An accumulation that changes over time' },
    { kind: 'flow',          label: 'Flow',           icon: '▶',  color: d.sdFlow.border,     hint: 'A rate that fills or drains a stock' },
    { kind: 'auxiliary',     label: 'Auxiliary',      icon: '◯',  color: d.sdAux.border,      hint: 'A computed intermediate variable' },
    { kind: 'constant',      label: 'Constant',       icon: '⊙',  color: d.sdConstant.border, hint: 'A fixed parameter' },
    { kind: 'tableFunction', label: 'Table Function', icon: '📈', color: d.sdTable.border,    hint: 'A graphical lookup relationship' },
    { kind: 'annotation',    label: 'Annotation',     icon: '📝', color: t.warning,           hint: 'A sticky note on the canvas' },
  ];
}

function PaletteBtn({ label, icon, color, hint, onClick, kind }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      draggable
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      onDragStart={e => { e.dataTransfer.setData('text/plain', kind); e.dataTransfer.effectAllowed = 'copy'; }}
      title={`Add ${label} — ${hint}`}
      aria-label={`Add ${label}`}
      style={{
        width: '44px', height: '44px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: hov ? color + '30' : color + '12',
        border: `2px solid ${hov ? color : color + '35'}`,
        borderRadius: t.radius.md,
        color, fontSize: '16px', fontWeight: t.fontWeight.semibold,
        cursor: 'grab', transition: 'all 0.15s',
        pointerEvents: 'auto',
      }}
    >{icon}</button>
  );
}

// Floating node-add palette — a permanent vertical strip of colored,
// drag-or-click buttons, one per addable node kind, styled after lens's
// NodePalette: no collapse step, its presence isn't optional. `left` is
// controlled by VisualDesigner so it can hug VariableExplorer's edge
// whether that panel is expanded or collapsed. Distinct from
// VariableExplorer's own per-section "+" buttons: this one is meant to be
// dragged straight onto a specific canvas position (handled by
// VisualDesigner's onDrop), same as dragging an item out of VariableExplorer.
export default function NodePalette({ items, left, onAdd }) {
  return (
    <div
      style={{
        position: 'absolute', left, top: '12px', zIndex: 10,
        maxHeight: 'calc(100% - 24px)', overflowY: 'auto', overscrollBehavior: 'contain',
        display: 'flex', flexDirection: 'column', gap: '6px',
        pointerEvents: 'none', transition: 'left 0.15s',
      }}
    >
      {items.map(item => (
        <PaletteBtn key={item.kind} label={item.label} icon={item.icon} color={item.color} hint={item.hint} kind={item.kind} onClick={() => onAdd(item.kind)} />
      ))}
    </div>
  );
}
