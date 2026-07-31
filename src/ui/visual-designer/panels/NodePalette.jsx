import { useState } from 'react';
import t from '../../shared/tokens.js';
import { PATTERN_CATALOG } from '../patterns.js';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';

// A function (not a module-scope constant) because sd* node colors are
// theme-dependent — see docs/decisions and ThemeContext.jsx's sdNodeColors.
export function paletteItems(d) {
  return [
    { kind: 'stock',         label: NODE_LABELS.stock.singular,         icon: '▭',  color: d.sdStock.border,    hint: NODE_LABELS.stock.hint },
    { kind: 'flow',          label: NODE_LABELS.flow.singular,          icon: '▶',  color: d.sdFlow.border,     hint: NODE_LABELS.flow.hint },
    { kind: 'auxiliary',     label: NODE_LABELS.auxiliary.singular,     icon: '◯',  color: d.sdAux.border,      hint: NODE_LABELS.auxiliary.hint },
    { kind: 'constant',      label: NODE_LABELS.constant.singular,      icon: '⊙',  color: d.sdConstant.border, hint: NODE_LABELS.constant.hint },
    { kind: 'tableFunction', label: NODE_LABELS.tableFunction.singular, icon: '📈', color: d.sdTable.border,    hint: NODE_LABELS.tableFunction.hint },
    { kind: 'annotation',    label: 'Annotation',     icon: '📝', color: t.warning,           hint: 'A sticky note on the canvas' },
  ];
}

// Same theme-resolution shape as paletteItems(d), for the Patterns section
// below — PATTERN_CATALOG itself stays pure/theme-agnostic (colorKey, not a
// resolved color), resolved here the same way paletteItems resolves d.sdX.
export function patternItems(d) {
  return PATTERN_CATALOG.map(p => ({ kind: p.id, label: p.label, icon: p.icon, color: d[p.colorKey], hint: p.description }));
}

function PaletteBtn({ label, icon, color, hint, onClick, kind, draggable = true }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      draggable={draggable}
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      onDragStart={draggable ? (e => { e.dataTransfer.setData('text/plain', kind); e.dataTransfer.effectAllowed = 'copy'; }) : undefined}
      title={`Add ${label} — ${hint}`}
      aria-label={`Add ${label}`}
      style={{
        width: '44px', height: '44px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: hov ? color + '30' : color + '12',
        border: `2px solid ${hov ? color : color + '35'}`,
        borderRadius: t.radius.md,
        color, fontSize: '16px', fontWeight: t.fontWeight.semibold,
        cursor: draggable ? 'grab' : 'pointer', transition: 'all 0.15s',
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
export default function NodePalette({ items, patterns, left, onAdd, onAddPattern }) {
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
      {patterns && patterns.length > 0 && (
        <>
          <div style={{ height: '1px', background: t.border, margin: '2px 4px', pointerEvents: 'auto' }} />
          {patterns.map(item => (
            <PaletteBtn key={item.kind} label={item.label} icon={item.icon} color={item.color} hint={item.hint} kind={item.kind} draggable={false} onClick={() => onAddPattern(item.kind)} />
          ))}
        </>
      )}
    </div>
  );
}
