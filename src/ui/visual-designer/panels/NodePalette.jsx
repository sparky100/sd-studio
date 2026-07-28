import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// A function (not a module-scope constant) because sd* node colors are
// theme-dependent — see docs/decisions and ThemeContext.jsx's sdNodeColors.
export function paletteItems(d) {
  return [
    { kind: 'stock',         label: 'Add Stock',      icon: '▭',  color: d.sdStock.border },
    { kind: 'flow',          label: 'Add Flow',       icon: '▶',  color: d.sdFlow.border },
    { kind: 'auxiliary',     label: 'Add Auxiliary',  icon: '◯',  color: d.sdAux.border },
    { kind: 'constant',      label: 'Add Constant',   icon: '⊙',  color: d.sdConstant.border },
    { kind: 'tableFunction', label: 'Add Table',      icon: '📈', color: d.sdTable.border },
    { kind: 'annotation',    label: 'Add Note',       icon: '📝', color: t.warning },
  ];
}

function PaletteBtn({ label, icon, color, onClick, kind }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      draggable
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      onDragStart={e => { e.dataTransfer.setData('text/plain', kind); e.dataTransfer.effectAllowed = 'copy'; }}
      title={label}
      aria-label={label}
      style={{
        width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: hov ? color + '30' : color + '12',
        border: `2px solid ${hov ? color : color + '35'}`,
        borderRadius: t.radius.md,
        color, fontSize: '16px', fontWeight: t.fontWeight.semibold,
        cursor: 'grab', transition: 'all 0.12s',
        pointerEvents: 'auto',
      }}
    >{icon}</button>
  );
}

// Floating node-add palette — a small collapsible strip of drag-or-click
// buttons, one per addable node kind. Distinct from VariableExplorer's own
// per-section "+" buttons: this one is meant to be dragged straight onto a
// specific canvas position (handled by VisualDesigner's onDrop), same as
// dragging an item out of VariableExplorer.
export default function NodePalette({ items, open, onToggleOpen, onAdd }) {
  const { C: d } = useTheme();

  return (
    <div style={{ position: 'absolute', left: '244px', top: '12px', zIndex: 10, display: 'flex', flexDirection: 'column', gap: t.space.xs, pointerEvents: 'none' }}>
      <button
        onClick={onToggleOpen} title={open ? 'Collapse Node Palette' : 'Expand Node Palette'}
        aria-label={open ? 'Collapse Node Palette' : 'Expand Node Palette'} aria-expanded={open}
        style={{
          width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.textMuted, fontSize: '15px', cursor: 'pointer', boxShadow: t.shadow.sm, flexShrink: 0,
          pointerEvents: 'auto',
        }}
      >{open ? '×' : '+'}</button>
      {open && (
        <div
          style={{
            display: 'flex', flexDirection: 'column', gap: '6px', padding: t.space.sm,
            background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            boxShadow: t.shadow.md, pointerEvents: 'auto',
          }}
        >
          {items.map(item => (
            <PaletteBtn key={item.kind} label={item.label} icon={item.icon} color={item.color} kind={item.kind} onClick={() => onAdd(item.kind)} />
          ))}
        </div>
      )}
    </div>
  );
}
