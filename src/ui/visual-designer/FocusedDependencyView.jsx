import { useEffect, useMemo, useRef } from 'react';
import { ReactFlow, Background, Controls, MarkerType, Position } from '@xyflow/react';
import { buildFocusedDependencyGraph } from './focusedDependencyGraph.js';
import { layoutFocusedDependencies } from './focusedDependencyLayout.js';
import t from '../shared/tokens.js';

// A separate, temporary Flow store keeps layout and viewport changes away from
// the authoring canvas. No change handlers here can write back to the model.
export default function FocusedDependencyView({ model, targetId, selectedId, onSelect, onExit, palette }) {
  const exitButton = useRef(null);
  useEffect(() => { exitButton.current?.focus(); }, []);
  const graph = useMemo(() => buildFocusedDependencyGraph(model, targetId), [model, targetId]);
  const layout = useMemo(() => layoutFocusedDependencies(graph), [graph]);
  const nodes = useMemo(() => (graph?.nodes || []).map(node => ({
    id: node.id,
    position: layout.positions[node.id],
    sourcePosition: Position.Right, targetPosition: Position.Left,
    selected: node.id === selectedId,
    data: { label: node.name, kind: node.kind },
    style: { width: layout.nodeWidth, height: layout.nodeHeight,
      background: palette.surface, color: palette.text, borderColor: palette.border },
  })), [graph, layout, selectedId, palette]);
  const edges = useMemo(() => (graph?.edges || []).map(edge => ({
    ...edge,
    type: 'default',
    label: edge.type === 'inflow' ? '+ inflow' : edge.type === 'outflow' ? '− outflow' :
      edge.type === 'initial-condition' ? 'initial condition' : undefined,
    markerEnd: { type: MarkerType.ArrowClosed },
  })), [graph]);
  const target = graph?.nodes.find(node => node.id === targetId);

  return (
    <section aria-label="Dependency view" onKeyDown={event => event.stopPropagation()}
      style={{ position: 'absolute', inset: 0, background: palette.bg, color: palette.text, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: t.space.md, display: 'flex', gap: t.space.md, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>Dependencies of {target?.name || 'variable'}</strong>
        <span>Immediate upstream inputs</span>
        <button ref={exitButton} type="button" onClick={onExit}
          style={{ padding: t.space.sm, background: palette.surfaceAlt, color: palette.text,
            border: `1px solid ${palette.border}`, borderRadius: t.radius.md, cursor: 'pointer' }}>Exit dependency view</button>
      </div>
      {graph?.warnings.some(warning => warning.type !== 'truncated') && (
        <div role="status" style={{ padding: t.space.md }}>
          {graph.warnings.filter(warning => warning.type !== 'truncated').map((warning, i) => (
            <div key={i}>{warning.message}</div>
          ))}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0 }}>
        <ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.2 }}
          nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false}
          deleteKeyCode={null} onNodeClick={(_, node) => onSelect(node.id, node.data.kind)}>
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </section>
  );
}
