import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';
import { IconTrendingUp, IconStickyNote, IconKindStock, IconKindFlow, IconKindAux, IconKindConstant } from '../../shared/Icon.jsx';

// A function (not a module-scope constant) because sd* node colors are
// theme-dependent — see docs/decisions and ThemeContext.jsx's sdNodeColors.
// The four variable kinds use monochrome typographic glyphs (theme-colored
// via the button's own `color`); tableFunction/annotation use themeable SVG
// icons instead of color emoji for the same reason — see Icon.jsx's header.
export function paletteItems(d) {
  return [
    { kind: 'stock',         label: NODE_LABELS.stock.singular,         icon: <IconKindStock size={18} />,    color: d.sdStock.border,    hint: NODE_LABELS.stock.hint },
    { kind: 'flow',          label: NODE_LABELS.flow.singular,          icon: <IconKindFlow size={18} />,     color: d.sdFlow.border,     hint: NODE_LABELS.flow.hint },
    { kind: 'auxiliary',     label: NODE_LABELS.auxiliary.singular,     icon: <IconKindAux size={18} />,      color: d.sdAux.border,      hint: NODE_LABELS.auxiliary.hint },
    { kind: 'constant',      label: NODE_LABELS.constant.singular,      icon: <IconKindConstant size={18} />, color: d.sdConstant.border, hint: NODE_LABELS.constant.hint },
    { kind: 'tableFunction', label: NODE_LABELS.tableFunction.singular, icon: <IconTrendingUp size={18} />, color: d.sdTable.border,    hint: NODE_LABELS.tableFunction.hint },
    { kind: 'annotation',    label: 'Annotation',     icon: <IconStickyNote size={18} />, color: t.warning,           hint: 'A sticky note on the canvas' },
  ];
}

// The four core variable kinds funnel through a single guided "+ Add" button
// (GuidedAddFlow, owned by VisualDesigner) instead of four colored squares.
const VARIABLE_KINDS = new Set(['stock', 'flow', 'auxiliary', 'constant']);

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
// The four variable kinds are hidden behind the single "+ Add" button (which
// opens GuidedAddFlow) to declutter the strip — drag-to-place is still
// available from VariableExplorer, whose rows carry their kind.
export default function NodePalette({ items, left, onAdd, guidedOpen, onOpenGuided, onCloseGuided }) {
  const { C: d } = useTheme();
  const directItems = items.filter(i => !VARIABLE_KINDS.has(i.kind));
  return (
    <div
      style={{
        position: 'absolute', left, top: '12px', zIndex: 10,
        maxHeight: 'calc(100% - 24px)', overflowY: 'auto', overscrollBehavior: 'contain',
        display: 'flex', flexDirection: 'column', gap: '6px',
        pointerEvents: 'none', transition: 'left 0.15s',
      }}
    >
      <button
        onClick={guidedOpen ? onCloseGuided : onOpenGuided}
        title={guidedOpen ? 'Close add-variable menu' : 'Add a variable (guided)'}
        aria-label={guidedOpen ? 'Close add-variable menu' : 'Add a variable'}
        aria-expanded={guidedOpen}
        style={{
          width: '44px', height: '44px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: guidedOpen ? d.accent : d.accent + '14',
          border: `2px solid ${guidedOpen ? d.accent : d.accent + '44'}`,
          borderRadius: t.radius.md,
          color: guidedOpen ? d.accentText : d.accent, fontSize: '20px', fontWeight: t.fontWeight.bold,
          cursor: 'pointer', transition: 'all 0.15s', pointerEvents: 'auto',
        }}
      >{guidedOpen ? '✕' : '+'}</button>
      {directItems.map(item => (
        <PaletteBtn key={item.kind} label={item.label} icon={item.icon} color={item.color} hint={item.hint} kind={item.kind} onClick={() => onAdd(item.kind)} />
      ))}
    </div>
  );
}
