import React, { useState, useCallback, useMemo } from 'react';
import { ReactFlow, Background, Controls, MiniMap, addEdge, useNodesState, useEdgesState } from '@xyflow/react';
import StockNode from './nodes/StockNode.jsx';
import FlowNode from './nodes/FlowNode.jsx';
import AuxiliaryNode from './nodes/AuxiliaryNode.jsx';
import ConstantNode from './nodes/ConstantNode.jsx';
import TableFunctionNode from './nodes/TableFunctionNode.jsx';
import CausalLinkEdge from './edges/CausalLinkEdge.jsx';
import InspectorPanel from './InspectorPanel.jsx';
import { detectLoops } from '../../engine/loops.js';
import t from '../shared/tokens.js';

const NODE_TYPES = {
  stock: StockNode,
  flow: FlowNode,
  auxiliary: AuxiliaryNode,
  constant: ConstantNode,
  tableFunction: TableFunctionNode,
};

const EDGE_TYPES = { causalLink: CausalLinkEdge };

function autoPosition(kind, index) {
  const positions = {
    stock: { y: 200, xBase: 80, xStep: 200 },
    flow: { y: 200, xBase: 200, xStep: 200 },
    auxiliary: { y: 400, xBase: 80, xStep: 160 },
    constant: { y: 520, xBase: 80, xStep: 160 },
    tableFunction: { y: 400, xBase: 260, xStep: 160 },
  };
  const p = positions[kind] || { y: 300, xBase: 80, xStep: 160 };
  return { x: p.xBase + index * p.xStep, y: p.y };
}

export function buildGraphFromModel(model) {
  const graph = model.graph || { nodes: {}, edges: [] };
  const nodes = [];
  const edges = [];

  const stockCount = {}, flowCount = {}, auxCount = {}, constCount = {}, tfCount = {};

  for (const s of (model.stocks || [])) {
    const idx = (stockCount[s.id] = Object.keys(stockCount).length);
    const position = graph.nodes?.[s.id] || autoPosition('stock', idx);
    nodes.push({ id: s.id, type: 'stock', position, data: { ...s } });
  }

  for (const f of (model.flows || [])) {
    const allStocks = model.stocks || [];
    const srcIdx = f.sourceStockId ? allStocks.findIndex(s => s.id === f.sourceStockId) : -1;
    const dstIdx = f.destStockId ? allStocks.findIndex(s => s.id === f.destStockId) : -1;
    let defaultPos;
    if (srcIdx >= 0 && dstIdx >= 0) {
      const sPos = graph.nodes?.[f.sourceStockId] || autoPosition('stock', srcIdx);
      const dPos = graph.nodes?.[f.destStockId] || autoPosition('stock', dstIdx);
      defaultPos = { x: (sPos.x + dPos.x) / 2, y: (sPos.y + dPos.y) / 2 - 30 };
    } else {
      const idx = Object.keys(flowCount).length;
      flowCount[f.id] = idx;
      defaultPos = autoPosition('flow', idx);
    }
    const position = graph.nodes?.[f.id] || defaultPos;
    nodes.push({ id: f.id, type: 'flow', position, data: { ...f } });

    if (f.sourceStockId) edges.push({ id: `e-${f.sourceStockId}-${f.id}`, source: f.sourceStockId, target: f.id, animated: false });
    if (f.destStockId) edges.push({ id: `e-${f.id}-${f.destStockId}`, source: f.id, target: f.destStockId, animated: false });
  }

  for (const a of (model.auxiliaries || [])) {
    const idx = Object.keys(auxCount).length; auxCount[a.id] = idx;
    const position = graph.nodes?.[a.id] || autoPosition('auxiliary', idx);
    nodes.push({ id: a.id, type: 'auxiliary', position, data: { ...a } });
  }

  for (const c of (model.constants || [])) {
    const idx = Object.keys(constCount).length; constCount[c.id] = idx;
    const position = graph.nodes?.[c.id] || autoPosition('constant', idx);
    nodes.push({ id: c.id, type: 'constant', position, data: { ...c } });
  }

  for (const tf of (model.tableFunctions || [])) {
    const idx = Object.keys(tfCount).length; tfCount[tf.id] = idx;
    const position = graph.nodes?.[tf.id] || autoPosition('tableFunction', idx);
    nodes.push({ id: tf.id, type: 'tableFunction', position, data: { ...tf } });
  }

  for (const link of (model.causalLinks || [])) {
    edges.push({
      id: link.id, source: link.fromId, target: link.toId,
      type: 'causalLink',
      data: { polarity: link.polarity, onTogglePolarity: null },
    });
  }

  return { nodes, edges };
}

export default function VisualDesigner({ model, onChange }) {
  const { nodes: initNodes, edges: initEdges } = useMemo(() => buildGraphFromModel(model), [model.id]);
  const [nodes, setNodes, onNodesChange] = useNodesState(initNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initEdges);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedType, setSelectedType] = useState(null);
  const [hoveredLoopId, setHoveredLoopId] = useState(null);

  const loops = useMemo(() => detectLoops(model), [model]);
  const allLoops = [...loops.reinforcing, ...loops.balancing];

  function getNodeType(id) {
    if ((model.stocks || []).find(s => s.id === id)) return 'stock';
    if ((model.flows || []).find(f => f.id === id)) return 'flow';
    if ((model.auxiliaries || []).find(a => a.id === id)) return 'auxiliary';
    if ((model.constants || []).find(c => c.id === id)) return 'constant';
    if ((model.tableFunctions || []).find(tf => tf.id === id)) return 'tableFunction';
    return null;
  }

  const onNodeClick = useCallback((_, node) => {
    setSelectedId(node.id);
    setSelectedType(getNodeType(node.id));
  }, [model]);

  const onNodeDragStop = useCallback((_, node) => {
    const newGraph = {
      ...model.graph,
      nodes: { ...(model.graph?.nodes || {}), [node.id]: { x: node.position.x, y: node.position.y } },
    };
    onChange({ ...model, graph: newGraph });
  }, [model, onChange]);

  const onNodesDelete = useCallback((deletedNodes) => {
    let updated = { ...model };
    for (const node of deletedNodes) {
      updated = {
        ...updated,
        stocks: (updated.stocks || []).filter(s => s.id !== node.id),
        flows: (updated.flows || []).filter(f => f.id !== node.id).map(f => ({
          ...f,
          sourceStockId: f.sourceStockId === node.id ? null : f.sourceStockId,
          destStockId: f.destStockId === node.id ? null : f.destStockId,
        })),
        auxiliaries: (updated.auxiliaries || []).filter(a => a.id !== node.id),
        constants: (updated.constants || []).filter(c => c.id !== node.id),
        tableFunctions: (updated.tableFunctions || []).filter(tf => tf.id !== node.id),
        graph: { ...updated.graph, nodes: Object.fromEntries(Object.entries(updated.graph?.nodes || {}).filter(([k]) => k !== node.id)) },
      };
    }
    onChange(updated);
  }, [model, onChange]);

  const onConnect = useCallback((params) => {
    const { source, target } = params;
    const isFlowToStock = (model.flows || []).find(f => f.id === source) && (model.stocks || []).find(s => s.id === target);
    const isStockToFlow = (model.stocks || []).find(s => s.id === source) && (model.flows || []).find(f => f.id === target);

    if (isFlowToStock) {
      const updated = { ...model, flows: (model.flows || []).map(f => f.id === source ? { ...f, destStockId: target } : f) };
      onChange(updated);
    } else if (isStockToFlow) {
      const updated = { ...model, flows: (model.flows || []).map(f => f.id === target ? { ...f, sourceStockId: source } : f) };
      onChange(updated);
    } else {
      const linkId = `cl_${Date.now()}`;
      const updated = { ...model, causalLinks: [...(model.causalLinks || []), { id: linkId, fromId: source, toId: target, polarity: '+' }] };
      onChange(updated);
    }
  }, [model, onChange]);

  function togglePolarity(linkId, newPolarity) {
    onChange({ ...model, causalLinks: (model.causalLinks || []).map(l => l.id === linkId ? { ...l, polarity: newPolarity } : l) });
  }

  const edgesWithHandlers = edges.map(e => e.type === 'causalLink'
    ? { ...e, data: { ...e.data, onTogglePolarity: togglePolarity } }
    : e);

  const hoveredLoop = allLoops.find(l => l.id === hoveredLoopId);
  const highlightedIds = hoveredLoop ? new Set(hoveredLoop.nodeIds) : new Set();

  const styledNodes = nodes.map(n => ({
    ...n,
    style: highlightedIds.has(n.id) ? { filter: 'brightness(0.85)' } : {},
  }));

  return React.createElement('div', { style: { display: 'flex', height: '100%', minHeight: '500px' } },
    React.createElement('div', { style: { flex: 1, position: 'relative' } },
      React.createElement(ReactFlow, {
        nodes: styledNodes, edges: edgesWithHandlers,
        nodeTypes: NODE_TYPES, edgeTypes: EDGE_TYPES,
        onNodesChange, onEdgesChange, onConnect,
        onNodeClick, onNodeDragStop, onNodesDelete,
        fitView: true,
      },
        React.createElement(Background, { color: '#f0f0f0', gap: 16 }),
        React.createElement(Controls),
        React.createElement(MiniMap, {
          nodeColor: (n) => {
            if (n.type === 'stock') return t.sdStock.fill;
            if (n.type === 'flow') return t.sdFlow.fill;
            if (n.type === 'auxiliary') return t.sdAux.fill;
            if (n.type === 'constant') return t.sdConstant.fill;
            if (n.type === 'tableFunction') return t.sdTable.fill;
            return '#eee';
          },
        }),
      ),

      // Loop overlay
      allLoops.length > 0 && React.createElement('div', {
        style: { position: 'absolute', bottom: '10px', left: '10px', background: 'rgba(255,255,255,0.95)', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, padding: '6px 10px', fontSize: t.fontSize.xs, zIndex: 5 },
      },
        React.createElement('div', { style: { fontWeight: t.fontWeight.semibold, marginBottom: '4px', color: '#555' } }, 'Feedback Loops'),
        React.createElement('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
          ...allLoops.map(loop => React.createElement('span', {
            key: loop.id,
            onMouseEnter: () => setHoveredLoopId(loop.id),
            onMouseLeave: () => setHoveredLoopId(null),
            style: {
              padding: '2px 8px', borderRadius: t.radius.full, cursor: 'default',
              background: loop.type === 'R' ? '#EAFAF1' : '#FEF9E7',
              color: loop.type === 'R' ? t.success : t.warning,
              border: `1px solid ${loop.type === 'R' ? t.success : t.warning}`,
              fontWeight: t.fontWeight.semibold,
            },
          }, loop.label)),
        ),
      ),
    ),

    // Inspector panel
    React.createElement('div', {
      style: { width: '300px', borderLeft: `1px solid ${t.surface.border}`, overflowY: 'auto', background: t.surface.panel },
    },
      React.createElement(InspectorPanel, { selectedId, selectedType, model, onChange }),
    ),
  );
}
