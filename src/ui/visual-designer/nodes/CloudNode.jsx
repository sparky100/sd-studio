import { Handle, Position } from '@xyflow/react';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconCloud } from '../../shared/Icon.jsx';

// 2G2 (ADR-031/UX-02): a boundary flow's cloud source/sink — "this
// material crosses the model boundary." Purely a derived rendering
// overlay (see cloudOverlay.js — this component never appears in
// model.graph.nodes and has no stored position of its own); its data
// just names which flow and which end (sourceStockId/destStockId) it
// stands in for.
//
// borderLight stroke, no fill, no label — the classic cumulus outline
// only, matching the plan's own spec. Deliberately NOT themed to any
// kind-specific color (sdStock/sdFlow/etc.) since a cloud isn't a
// variable kind at all.
//
// Interaction: click is handled by VisualDesigner's onNodeClick (which
// recognizes the cloud id and redirects to selecting the underlying flow,
// with the corresponding Inspector field focused) rather than anything
// here. The Handles below exist so dragging a connection from a cloud
// onto a stock (or vice versa) works through React Flow's ordinary
// connection gesture — onConnect recognizes the cloud id and patches the
// flow's sourceStockId/destStockId instead of the usual variable-to-
// variable wiring.
export default function CloudNode({ data }) {
  const { C: d } = useTheme();
  const label = data.field === 'sourceStockId'
    ? 'Source is outside the model boundary — click to connect it to a Stock, or drag from here onto one'
    : 'Destination is outside the model boundary — click to connect it to a Stock, or drag from here onto one';

  return (
    <div
      title={label}
      style={{
        width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: d.borderLight, cursor: 'pointer',
      }}
    >
      <IconCloud size={36} strokeWidth={1.5} />
      <Handle type="source" position={Position.Right} id="right" style={{ opacity: 0 }} />
      <Handle type="target" position={Position.Left} id="left" style={{ opacity: 0 }} />
    </div>
  );
}
