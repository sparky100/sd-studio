import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, Background, Controls, MarkerType, Position, ViewportPortal } from '@xyflow/react';
import { buildFocusedDependencyGraph, buildFocusedInfluenceIndex, buildFocusedInfluenceGraph, buildFocusedSubModelGraph, buildSubModelBoundaryGraph } from './focusedDependencyGraph.js';
import { layoutFocusedDependencies, layoutSubModelBoundary } from './focusedDependencyLayout.js';
import { defaultFocusArrangement } from './focusedDependencyOrdering.js';
import FocusViewExport from './panels/FocusViewExport.jsx';
import t from '../shared/tokens.js';
import { IconKindStock, IconKindFlow, IconKindAux, IconKindConstant, IconTrendingUp } from '../shared/Icon.jsx';

// Match the Variable Explorer's SD glyphs, with text so type never depends on colour.
const NODE_TYPES = {
  stock: { label: 'Stock', Icon: IconKindStock, colorKey: 'sdStock' },
  flow: { label: 'Flow', Icon: IconKindFlow, colorKey: 'sdFlow' },
  auxiliary: { label: 'Auxiliary', Icon: IconKindAux, colorKey: 'sdAux' },
  constant: { label: 'Constant', Icon: IconKindConstant, colorKey: 'sdConstant' },
  tableFunction: { label: 'Table Function', Icon: IconTrendingUp, colorKey: 'sdTable' },
  subModel: { label: 'Sub-model', Icon: IconKindAux, colorKey: 'sdAux' },
};

// A separate, temporary Flow store keeps layout and viewport changes away from
// the authoring canvas. No change handlers here can write back to the model.
export default function FocusedDependencyView({ model, targetId, subModelId, selectedId, onSelect, onRefocus, onExit, palette }) {
  const [history, setHistory] = useState([]);
  const [restored, setRestored] = useState(null);
  const [direction, setDirection] = useState('dependencies');
  const influenceIndex = useMemo(() => direction === 'influences' ? buildFocusedInfluenceIndex(model) : null, [model, direction]);
  const subModelIndex = useMemo(() => subModelId ? buildFocusedInfluenceIndex(model) : null, [model, subModelId]);
  const buildGraph = useCallback((id, expandedIds = [], mode = direction) => id === subModelId
    ? buildSubModelBoundaryGraph(model, subModelId, subModelIndex) : mode === 'influences'
    ? buildFocusedInfluenceGraph(influenceIndex || buildFocusedInfluenceIndex(model), id, expandedIds)
    : buildFocusedDependencyGraph(model, id, expandedIds), [model, direction, influenceIndex, subModelId, subModelIndex]);
  // Resolve against the live model: a deleted variable is no longer a destination.
  const variables = [model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions, model.subModels].flatMap(items => items || []);
  const previousIndex = history.findLastIndex(entry => variables.some(variable => variable.id === entry.targetId));
  const previous = history[previousIndex];
  const previousName = variables.find(variable => variable.id === previous?.targetId)?.name;
  return <DependencyDiagram key={`${targetId}:${direction}`} {...{ model, targetId, selectedId, onSelect, onExit, palette, direction, buildGraph }}
    restored={restored} previousName={previousName}
    onDirectionChange={mode => {
      setRestored(null);
      setDirection(mode);
    }}
    onRefocus={(id, snapshot) => {
      setHistory(entries => [...entries, snapshot]);
      setRestored(null);
      onRefocus(id);
    }}
    onBack={() => {
      if (!previous) return;
      const graph = buildGraph(previous.targetId, previous.expandedIds, previous.direction);
      const selection = graph.nodes.find(node => node.id === previous.selectedId) || graph.nodes.find(node => node.id === previous.targetId);
      setHistory(history.slice(0, previousIndex));
      setRestored(previous);
      setDirection(previous.direction);
      onRefocus(previous.targetId);
      if (selection) onSelect(selection.id, selection.kind);
    }} />;
}

function DependencyDiagram({ model, targetId, selectedId, onSelect, onRefocus, onExit, palette, restored, previousName, onBack, direction, onDirectionChange, buildGraph }) {
  const exitButton = useRef(null);
  const diagramRoot = useRef(null);
  useEffect(() => { exitButton.current?.focus(); }, []);
  const [expandedIds, setExpandedIds] = useState(() => restored?.expandedIds || []);
  const restoreViewport = useRef(restored?.viewport);
  const [flow, setFlow] = useState(null);
  const toggleExpanded = id => setExpandedIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
  const graph = useMemo(() => buildGraph(targetId, expandedIds), [buildGraph, targetId, expandedIds]);
  const [arrangeBy, setArrangeBy] = useState(() => restored?.arrangeBy ?? defaultFocusArrangement(graph));
  // A depth-limited node is only potentially expandable. Check its immediate
  // inputs before offering a control (e.g. a flow with equation "1" is a leaf).
  const expandableIds = useMemo(() => new Set((graph?.nodes || [])
    .filter(node => node.id !== targetId && node.expandable &&
      buildGraph(node.id)?.edges.length > 0)
    .map(node => node.id)), [graph, buildGraph, targetId]);
  // Forget branches removed by collapse or edits, including disconnected cycles.
  // Shared nodes remain expanded while any visible branch still reaches them.
  useEffect(() => {
    const valid = new Set(graph?.nodes.filter(node => node.expandable).map(node => node.id));
    setExpandedIds(ids => ids.every(id => valid.has(id)) ? ids : ids.filter(id => valid.has(id)));
  }, [graph]);
  const layout = useMemo(() => graph?.direction === 'boundary'
    ? layoutSubModelBoundary(graph, { arrangeBy, model })
    : layoutFocusedDependencies(graph, { arrangeBy, model }), [graph, arrangeBy, model]);
  useEffect(() => {
    if (!flow) return;
    const frame = requestAnimationFrame(() => {
      if (restoreViewport.current) {
        flow.setViewport(restoreViewport.current);
        restoreViewport.current = null;
      } else flow.fitView({ padding: 0.2 });
    });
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
      {node.outsideSubModel && <small>Outside sub-model</small>}
      <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: t.space.xs, fontSize: t.fontSize.xs, color: colors.text }}>
        <Icon size={13} />{label}
      </span>
      {expandableIds.has(node.id) && node.expandable !== false && <button type="button" className="nodrag nopan" data-html2canvas-ignore
        aria-label={`${expandedIds.includes(node.id) ? 'Collapse' : 'Expand'} ${direction} of ${node.name}`}
        aria-expanded={expandedIds.includes(node.id)}
        title={`${expandedIds.includes(node.id) ? 'Collapse' : 'Expand'} ${direction} of ${node.name}`}
        onClick={event => { event.stopPropagation(); toggleExpanded(node.id); }}
        style={{ position: 'absolute', right: 4, bottom: 4, width: 22, height: 22,
          padding: 0, borderRadius: t.radius.sm, border: `1px solid ${colors.border}`,
          background: colors.fill, color: palette.text, cursor: 'pointer', fontSize: t.fontSize.md }}>
        {expandedIds.includes(node.id) ? '−' : '+'}
      </button>}
    </span>, kind: node.kind },
    style: { width: layout.nodeWidth, height: layout.nodeHeight,
      background: colors.fill, color: palette.text, borderColor: colors.border,
      // Match Design's selection ring without replacing the variable's colours.
      '--xy-node-boxshadow-selected': `0 0 0 2px ${colors.border}, 0 0 12px ${colors.border}44` },
    };
  }), [graph, layout, selectedId, palette, expandedIds, expandableIds, direction]);
  const edges = useMemo(() => (graph?.edges || []).map(edge => ({
    ...edge,
    type: 'default',
    label: [edge.type === 'inflow' ? '+ inflow' : edge.type === 'outflow' ? '− outflow' :
      edge.type === 'initial-condition' ? 'initial condition' :
      edge.polarity === '+' ? '+ raises' : edge.polarity === '-' ? '− lowers' : '',
      edge.memberLinks > 1 ? `${edge.memberLinks} members` : '',
      edge.cycle ? 'feedback' : ''].filter(Boolean).join(' · ') || undefined,
    ...(edge.cycle ? { style: { stroke: palette.accent, strokeDasharray: '5 3' } } : {}),
    markerEnd: { type: MarkerType.ArrowClosed },
  })), [graph, palette]);
  // Labelled outlines for the boundary view's per-sub-model blocks. They are
  // drawn in flow coordinates, not as nodes, so they can't be selected or
  // refocused and the graph's node list stays the model's variables.
  const groupBlocks = useMemo(() => (layout?.groups || []).map(group => {
    const name = group.groupId == null ? 'No sub-model'
      : (model.subModels || model.sectors || []).find(item => item.id === group.groupId)?.name || group.groupId;
    return { ...group, label: `${name}${group.continued ? ' (cont.)' : ''} · ${group.count}` };
  }), [layout, model]);
  const target = graph?.nodes.find(node => node.id === targetId);
  const selected = graph?.nodes.find(node => node.id === selectedId);
  const buttonStyle = { padding: t.space.sm, background: palette.surfaceAlt, color: palette.text,
    border: `1px solid ${palette.border}`, borderRadius: t.radius.md, cursor: 'pointer' };

  return (
    <section aria-label="Dependency view" onKeyDown={event => event.stopPropagation()}
      style={{ position: 'absolute', inset: 0, background: palette.bg, color: palette.text, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: t.space.md, display: 'flex', gap: t.space.md, alignItems: 'center', flexWrap: 'wrap' }}>
        {previousName && <button type="button" style={buttonStyle} onClick={onBack}
          title={`Back to ${previousName}`}>← Back</button>}
        <strong>{graph?.label || `${direction === 'influences' ? 'Influences' : 'Dependencies'} of ${target?.name || 'variable'}`}</strong>
        {graph?.direction !== 'boundary' && (
          <select aria-label="Exploration direction" value={direction} style={buttonStyle} disabled={!!graph?.label}
            onChange={event => onDirectionChange(event.target.value)}>
            <option value="dependencies">Dependencies</option>
            <option value="influences">Influences</option>
          </select>
        )}
        <label style={{ display: 'flex', gap: t.space.xs, alignItems: 'center' }}>
          Arrange by
          <select aria-label="Arrange by" value={arrangeBy} style={buttonStyle}
            onChange={event => setArrangeBy(event.target.value)}>
            <option value="relationship">Relationship type</option>
            <option value="sub-model">Sub-model</option>
            <option value="alphabetical">Alphabetical</option>
          </select>
        </label>
        <span>{graph?.label ? 'Members and boundary relationships' : direction === 'influences' ? 'Directly influenced variables' : 'Upstream dependencies'}{graph?.edges.some(edge => edge.cycle) ? ' · Dashed edges show feedback' : ''}</span>
        {selected && selected.id !== targetId && <>
          {expandableIds.has(selected.id) && <button type="button" style={buttonStyle} onClick={() => toggleExpanded(selected.id)}>{expandedIds.includes(selected.id) ? 'Collapse' : 'Expand'} {selected.name}</button>}
          <button type="button" style={buttonStyle} onClick={() => onRefocus(selected.id, {
            targetId, selectedId, expandedIds, direction, arrangeBy, viewport: flow?.getViewport(),
          })}>Refocus on {selected.name}</button>
        </>}
        <FocusViewExport canvasRoot={diagramRoot} modelName={model.name} targetName={graph?.label || target?.name || 'variable'}
          direction={direction} arrangeBy={arrangeBy} palette={palette} buttonStyle={buttonStyle} />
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
      <div ref={diagramRoot} style={{ flex: 1, minHeight: 0 }}>
        <ReactFlow nodes={nodes} edges={edges} fitView={!restored?.viewport} fitViewOptions={{ padding: 0.2 }} onInit={setFlow}
          nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false}
          deleteKeyCode={null} onNodeClick={(_, node) => onSelect(node.id, node.data.kind)}>
          <Background />
          <Controls showInteractive={false} />
          {groupBlocks.length > 0 && <ViewportPortal>
            {groupBlocks.map(group => (
              <div key={group.id} data-testid="boundary-group" aria-hidden="true"
                style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${group.x}px, ${group.y}px)`,
                  width: group.width, height: group.height, boxSizing: 'border-box', pointerEvents: 'none',
                  border: `1px dashed ${palette.border}`, borderRadius: t.radius.md }}>
                <div title={group.label} style={{ padding: `2px ${t.space.sm}`, fontSize: t.fontSize.xs, color: palette.textMuted,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.label}</div>
              </div>
            ))}
          </ViewportPortal>}
        </ReactFlow>
      </div>
    </section>
  );
}
