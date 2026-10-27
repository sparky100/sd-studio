import { useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, Background, Controls, MarkerType, Position } from '@xyflow/react';
import { buildFocusedDependencyGraph } from './focusedDependencyGraph.js';
import { layoutFocusedDependencies } from './focusedDependencyLayout.js';
import t from '../shared/tokens.js';
import { IconKindStock, IconKindFlow, IconKindAux, IconKindConstant, IconTrendingUp } from '../shared/Icon.jsx';

// Match the Variable Explorer's SD glyphs, with text so type never depends on colour.
const NODE_TYPES = {
  stock: { label: 'Stock', Icon: IconKindStock, colorKey: 'sdStock' },
  flow: { label: 'Flow', Icon: IconKindFlow, colorKey: 'sdFlow' },
  auxiliary: { label: 'Auxiliary', Icon: IconKindAux, colorKey: 'sdAux' },
  constant: { label: 'Constant', Icon: IconKindConstant, colorKey: 'sdConstant' },
  tableFunction: { label: 'Table Function', Icon: IconTrendingUp, colorKey: 'sdTable' },
};

// A separate, temporary Flow store keeps layout and viewport changes away from
// the authoring canvas. No change handlers here can write back to the model.
export default function FocusedDependencyView({ model, targetId, selectedId, onSelect, onRefocus, onExit, palette }) {
  const exitButton = useRef(null);
  useEffect(() => { exitButton.current?.focus(); }, []);
  const [expandedIds, setExpandedIds] = useState([]);
  const [flow, setFlow] = useState(null);
  const graph = useMemo(() => buildFocusedDependencyGraph(model, targetId, expandedIds), [model, targetId, expandedIds]);
  // Forget branches removed by collapse or edits, including disconnected cycles.
  // Shared nodes remain expanded while any visible branch still reaches them.
  useEffect(() => {
    const valid = new Set(graph?.nodes.filter(node => node.expandable).map(node => node.id));
    setExpandedIds(ids => ids.every(id => valid.has(id)) ? ids : ids.filter(id => valid.has(id)));
  }, [graph]);
  const layout = useMemo(() => layoutFocusedDependencies(graph), [graph]);
  useEffect(() => {
    if (!flow) return;
    const frame = requestAnimationFrame(() => flow.fitView({ padding: 0.2 }));
    return () => cancelAnimationFrame(frame);
  }, [flow, layout]);
  const nodes = useMemo(() => (graph?.nodes || []).map(node => {
    const { label, Icon, colorKey } = NODE_TYPES[node.kind];
    const colors = palette[colorKey];
    return {
    id: node.id,
    position: layout.positions[node.id],
    sourcePosition: Position.Right, targetPosition: Position.Left,
    selected: node.id === selectedId,
    data: { label: <span>
      <strong title={node.name} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.name}</strong>
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: t.space.xs, fontSize: t.fontSize.xs, color: colors.text }}>
        <Icon size={13} />{label}
      </span>
    </span>, kind: node.kind },
    style: { width: layout.nodeWidth, height: layout.nodeHeight,
      background: colors.fill, color: palette.text, borderColor: colors.border,
      // Match Design's selection ring without replacing the variable's colours.
      '--xy-node-boxshadow-selected': `0 0 0 2px ${colors.border}, 0 0 12px ${colors.border}44` },
    };
  }), [graph, layout, selectedId, palette]);
  const edges = useMemo(() => (graph?.edges || []).map(edge => ({
    ...edge,
    type: 'default',
    label: [edge.type === 'inflow' ? '+ inflow' : edge.type === 'outflow' ? '− outflow' :
      edge.type === 'initial-condition' ? 'initial condition' : '', edge.cycle ? 'feedback' : ''].filter(Boolean).join(' · ') || undefined,
    ...(edge.cycle ? { style: { stroke: palette.accent, strokeDasharray: '5 3' } } : {}),
    markerEnd: { type: MarkerType.ArrowClosed },
  })), [graph, palette]);
  const target = graph?.nodes.find(node => node.id === targetId);
  const selected = graph?.nodes.find(node => node.id === selectedId);
  const buttonStyle = { padding: t.space.sm, background: palette.surfaceAlt, color: palette.text,
    border: `1px solid ${palette.border}`, borderRadius: t.radius.md, cursor: 'pointer' };

  return (
    <section aria-label="Dependency view" onKeyDown={event => event.stopPropagation()}
      style={{ position: 'absolute', inset: 0, background: palette.bg, color: palette.text, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: t.space.md, display: 'flex', gap: t.space.md, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>Dependencies of {target?.name || 'variable'}</strong>
        <span>Upstream dependencies{graph?.edges.some(edge => edge.cycle) ? ' · Dashed edges show feedback' : ''}</span>
        {selected && selected.id !== targetId && <>
          {selected.expandable && <button type="button" style={buttonStyle} onClick={() => {
            setExpandedIds(ids => ids.includes(selected.id) ? ids.filter(id => id !== selected.id) : [...ids, selected.id]);
          }}>{expandedIds.includes(selected.id) ? 'Collapse' : 'Expand'} {selected.name}</button>}
          <button type="button" style={buttonStyle} onClick={() => onRefocus(selected.id)}>Refocus on {selected.name}</button>
        </>}
        <button ref={exitButton} type="button" onClick={onExit}
          style={buttonStyle}>Exit dependency view</button>
      </div>
      {graph?.warnings.some(warning => warning.type !== 'truncated') && (
        <div role="status" style={{ padding: t.space.md }}>
          {graph.warnings.filter(warning => warning.type !== 'truncated').map((warning, i) => (
            <div key={i}>{warning.message}</div>
          ))}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0 }}>
        <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.2 }} onInit={setFlow}
          nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false}
          deleteKeyCode={null} onNodeClick={(_, node) => onSelect(node.id, node.data.kind)}>
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </section>
  );
}
