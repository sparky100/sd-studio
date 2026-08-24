import { createPortal } from 'react-dom';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_SHAPES, DEFAULT_SHAPE } from '../nodeShapes.js';
import { IconTrash, IconDuplicate } from '../../shared/Icon.jsx';

function nodeBounds(node) {
  const def = NODE_SHAPES[node.type] || DEFAULT_SHAPE;
  const width = node.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width);
  const height = node.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height);
  return { left: node.position.x, top: node.position.y, right: node.position.x + width, bottom: node.position.y + height };
}

// Floating bulk-action toolbar for a multi-node selection (Shift-drag a
// selection box, or Ctrl/Cmd-click multiple nodes — both built into
// React Flow, wired up in VisualDesigner via onSelectionChange). Portal-
// rendered above the selection's bounding box, same fixed-position +
// document.body pattern as ContextMenu.jsx. Only shown for 2+ selected
// nodes — a single selected node already has Duplicate/Delete/Sector via
// the node context menu and the Inspector panel.
export default function SelectionToolbar({ selectedNodes, reactFlowInstance, sectors, onAssignSector, onDuplicate, onDelete }) {
  const { C: d } = useTheme();
  if (!reactFlowInstance || selectedNodes.length < 2) return null;

  const boxes = selectedNodes.map(nodeBounds);
  const left = Math.min(...boxes.map(b => b.left));
  const top = Math.min(...boxes.map(b => b.top));
  const right = Math.max(...boxes.map(b => b.right));

  const topCenter = reactFlowInstance.flowToScreenPosition({ x: (left + right) / 2, y: top });

  // minHeight 36px, not the full 44px touch-target convention: this is a
  // dense floating toolbar hugging a selection box, and several of these
  // sit in a row — 36px is the common "compact but still tappable" floor
  // (matches most pro design-tool toolbars) without ballooning the pill's
  // height relative to a small selection.
  const btnStyle = {
    padding: '6px 10px', minHeight: '36px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: '4px',
    background: 'none', border: 'none', borderRadius: t.radius.sm,
    cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: d.text, whiteSpace: 'nowrap',
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        left: topCenter.x, top: topCenter.y - 10,
        transform: 'translate(-50%, -100%)',
        display: 'flex', alignItems: 'center', gap: '2px',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        boxShadow: t.shadow.lg, padding: '4px', zIndex: 1000, fontFamily: t.fontFamily,
      }}
    >
      <span style={{ padding: '0 6px', fontSize: t.fontSize.xs, color: d.textMuted, whiteSpace: 'nowrap' }}>{selectedNodes.length} selected</span>
      <div style={{ width: '1px', height: '18px', background: d.border }} />
      {sectors && sectors.length > 0 && (
        <>
          <select
            defaultValue="__placeholder__"
            onChange={e => {
              const v = e.target.value;
              if (v === '__placeholder__') return;
              onAssignSector(v || null);
              e.target.value = '__placeholder__'; // reset — this is a one-shot action, not a persistent selection
            }}
            title="Add selected nodes to a sub-model — also groups them under its container on canvas" aria-label="Add selected nodes to a sub-model"
            style={{ ...btnStyle, padding: '5px 6px', border: `1px solid ${d.border}`, background: d.surfaceAlt, cursor: 'pointer' }}
          >
            <option value="__placeholder__" disabled>Add to sub-model…</option>
            <option value="">(none)</option>
            {sectors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <div style={{ width: '1px', height: '18px', background: d.border }} />
        </>
      )}
      <button style={btnStyle} onClick={onDuplicate} title="Duplicate selected nodes" aria-label="Duplicate selected nodes"><IconDuplicate size={14} /> Duplicate</button>
      <button style={{ ...btnStyle, color: d.danger }} onClick={onDelete} title="Delete selected nodes" aria-label="Delete selected nodes"><IconTrash size={14} /> Delete</button>
    </div>,
    document.body,
  );
}
