import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { ReactFlow, Background, Controls, MiniMap, useNodesState, useEdgesState } from '@xyflow/react';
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
    stock:         { y: 200, xBase:  80, xStep: 200 },
    flow:          { y: 200, xBase: 200, xStep: 200 },
    auxiliary:     { y: 400, xBase:  80, xStep: 160 },
    constant:      { y: 520, xBase:  80, xStep: 160 },
    tableFunction: { y: 400, xBase: 260, xStep: 160 },
  };
  const p = positions[kind] || { y: 300, xBase: 80, xStep: 160 };
  return { x: p.xBase + index * p.xStep, y: p.y };
}

export function buildGraphFromModel(model) {
  const graphNodes = model.graph?.nodes || {};
  const nodes = [];
  const edges = [];

  (model.stocks || []).forEach((s, i) => {
    nodes.push({ id: s.id, type: 'stock', position: graphNodes[s.id] || autoPosition('stock', i), data: { ...s } });
  });

  (model.flows || []).forEach((f, i) => {
    const allStocks = model.stocks || [];
    const srcIdx = f.sourceStockId ? allStocks.findIndex(s => s.id === f.sourceStockId) : -1;
    const dstIdx = f.destStockId  ? allStocks.findIndex(s => s.id === f.destStockId)  : -1;
    let defaultPos;
    if (srcIdx >= 0 && dstIdx >= 0) {
      const sPos = graphNodes[f.sourceStockId] || autoPosition('stock', srcIdx);
      const dPos = graphNodes[f.destStockId]  || autoPosition('stock', dstIdx);
      defaultPos = { x: (sPos.x + dPos.x) / 2, y: (sPos.y + dPos.y) / 2 - 60 };
    } else {
      defaultPos = autoPosition('flow', i);
    }
    nodes.push({ id: f.id, type: 'flow', position: graphNodes[f.id] || defaultPos, data: { ...f } });
    if (f.sourceStockId) edges.push({ id: `e-${f.sourceStockId}-${f.id}`, source: f.sourceStockId, target: f.id });
    if (f.destStockId)   edges.push({ id: `e-${f.id}-${f.destStockId}`, source: f.id, target: f.destStockId });
  });

  (model.auxiliaries || []).forEach((a, i) => {
    nodes.push({ id: a.id, type: 'auxiliary', position: graphNodes[a.id] || autoPosition('auxiliary', i), data: { ...a } });
  });

  (model.constants || []).forEach((c, i) => {
    nodes.push({ id: c.id, type: 'constant', position: graphNodes[c.id] || autoPosition('constant', i), data: { ...c } });
  });

  (model.tableFunctions || []).forEach((tf, i) => {
    nodes.push({ id: tf.id, type: 'tableFunction', position: graphNodes[tf.id] || autoPosition('tableFunction', i), data: { ...tf } });
  });

  (model.causalLinks || []).forEach(link => {
    edges.push({ id: link.id, source: link.fromId, target: link.toId, type: 'causalLink', data: { polarity: link.polarity, onTogglePolarity: null } });
  });

  return { nodes, edges };
}

// Key that changes whenever model structure changes (IDs, names, connections, values)
function modelStructureKey(model) {
  return [
    ...(model.stocks        || []).map(s  => `s:${s.id}:${s.name}`),
    ...(model.flows         || []).map(f  => `f:${f.id}:${f.name}:${f.sourceStockId}:${f.destStockId}`),
    ...(model.auxiliaries   || []).map(a  => `a:${a.id}:${a.name}`),
    ...(model.constants     || []).map(c  => `c:${c.id}:${c.name}:${c.value}`),
    ...(model.tableFunctions|| []).map(tf => `tf:${tf.id}:${tf.name}`),
    ...(model.causalLinks   || []).map(l  => `l:${l.id}:${l.polarity}`),
  ].join('|');
}

export default function VisualDesigner({ model, onChange }) {
  const initial = useMemo(() => buildGraphFromModel(model), []); // eslint-disable-line
  const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
  const [selectedId, setSelectedId]     = useState(null);
  const [selectedType, setSelectedType] = useState(null);
  const [hoveredLoopId, setHoveredLoopId] = useState(null);

  // ── Keep canvas in sync with model changes from Forms Editor ────────────────
  const structureKey = modelStructureKey(model);
  useEffect(() => {
    const { nodes: n, edges: e } = buildGraphFromModel(model);
    setNodes(n);
    setEdges(e);
  }, [structureKey]); // eslint-disable-line

  // ── Loop detection ──────────────────────────────────────────────────────────
  const loops = useMemo(() => detectLoops(model), [model]);
  const allLoops = [...loops.reinforcing, ...loops.balancing];
  const hoveredLoop = allLoops.find(l => l.id === hoveredLoopId);
  const highlightedIds = hoveredLoop ? new Set(hoveredLoop.nodeIds) : new Set();

  // ── Node type lookup ────────────────────────────────────────────────────────
  function getNodeType(id) {
    if ((model.stocks        || []).find(s  => s.id  === id)) return 'stock';
    if ((model.flows         || []).find(f  => f.id  === id)) return 'flow';
    if ((model.auxiliaries   || []).find(a  => a.id  === id)) return 'auxiliary';
    if ((model.constants     || []).find(c  => c.id  === id)) return 'constant';
    if ((model.tableFunctions|| []).find(tf => tf.id === id)) return 'tableFunction';
    return null;
  }

  // ── Handlers ────────────────────────────────────────────────────────────────
  const onNodeClick = useCallback((_, node) => {
    setSelectedId(node.id);
    setSelectedType(getNodeType(node.id));
  }, [model]);

  const onNodeDragStop = useCallback((_, node) => {
    const newGraph = {
      ...(model.graph || {}),
      nodes: { ...(model.graph?.nodes || {}), [node.id]: { x: node.position.x, y: node.position.y } },
    };
    onChange({ ...model, graph: newGraph });
  }, [model, onChange]);

  const onNodesDelete = useCallback((deletedNodes) => {
    let updated = { ...model };
    for (const node of deletedNodes) {
      const id = node.id;
      updated = {
        ...updated,
        stocks:         (updated.stocks        || []).filter(s  => s.id  !== id),
        flows:          (updated.flows         || []).filter(f  => f.id  !== id).map(f => ({
          ...f,
          sourceStockId: f.sourceStockId === id ? null : f.sourceStockId,
          destStockId:   f.destStockId   === id ? null : f.destStockId,
        })),
        auxiliaries:    (updated.auxiliaries   || []).filter(a  => a.id  !== id),
        constants:      (updated.constants     || []).filter(c  => c.id  !== id),
        tableFunctions: (updated.tableFunctions|| []).filter(tf => tf.id !== id),
        causalLinks:    (updated.causalLinks   || []).filter(l  => l.fromId !== id && l.toId !== id),
        graph: {
          ...(updated.graph || {}),
          nodes: Object.fromEntries(Object.entries(updated.graph?.nodes || {}).filter(([k]) => k !== id)),
        },
      };
    }
    onChange(updated);
  }, [model, onChange]);

  const onConnect = useCallback((params) => {
    const { source, target } = params;
    const isFlow   = (model.flows  || []).find(f => f.id === source);
    const isDest   = (model.stocks || []).find(s => s.id === target);
    const isSrc    = (model.stocks || []).find(s => s.id === source);
    const isFlowTg = (model.flows  || []).find(f => f.id === target);

    if (isFlow && isDest) {
      onChange({ ...model, flows: (model.flows || []).map(f => f.id === source ? { ...f, destStockId: target } : f) });
    } else if (isSrc && isFlowTg) {
      onChange({ ...model, flows: (model.flows || []).map(f => f.id === target ? { ...f, sourceStockId: source } : f) });
    } else {
      const linkId = `cl_${Date.now()}`;
      onChange({ ...model, causalLinks: [...(model.causalLinks || []), { id: linkId, fromId: source, toId: target, polarity: '+' }] });
    }
  }, [model, onChange]);

  function togglePolarity(linkId, newPolarity) {
    onChange({ ...model, causalLinks: (model.causalLinks || []).map(l => l.id === linkId ? { ...l, polarity: newPolarity } : l) });
  }

  // ── Enrich causal link edges with toggle handler ─────────────────────────
  const edgesWithHandlers = edges.map(e =>
    e.type === 'causalLink' ? { ...e, data: { ...e.data, onTogglePolarity: togglePolarity } } : e
  );

  // ── Highlight hovered loop nodes ─────────────────────────────────────────
  const styledNodes = nodes.map(n => ({
    ...n,
    style: highlightedIds.has(n.id) ? { filter: 'brightness(0.80)', outline: `2px solid ${t.navy}` } : {},
  }));

  // ── Empty-canvas hint ────────────────────────────────────────────────────
  const isEmpty = nodes.length === 0;

  return React.createElement('div', { style: { display: 'flex', height: '100%', minHeight: '500px' } },

    // ── Canvas ──────────────────────────────────────────────────────────────
    React.createElement('div', { style: { flex: 1, position: 'relative' } },
      React.createElement(ReactFlow, {
        nodes: styledNodes,
        edges: edgesWithHandlers,
        nodeTypes: NODE_TYPES,
        edgeTypes: EDGE_TYPES,
        onNodesChange,
        onEdgesChange,
        onConnect,
        onNodeClick,
        onNodeDragStop,
        onNodesDelete,
        fitView: true,
        fitViewOptions: { padding: 0.2 },
      },
        React.createElement(Background, { color: '#e8e8e8', gap: 20 }),
        React.createElement(Controls),
        React.createElement(MiniMap, {
          nodeColor: n => {
            if (n.type === 'stock')         return t.sdStock.fill;
            if (n.type === 'flow')          return t.sdFlow.fill;
            if (n.type === 'auxiliary')     return t.sdAux.fill;
            if (n.type === 'constant')      return t.sdConstant.fill;
            if (n.type === 'tableFunction') return t.sdTable.fill;
            return '#eee';
          },
        }),
      ),

      // Empty state hint
      isEmpty && React.createElement('div', {
        style: {
          position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
          justifyContent: 'center', pointerEvents: 'none', color: '#bbb', fontSize: t.fontSize.sm,
        },
      }, 'Add stocks and flows in the Forms Editor to see them here'),

      // Loop overlay
      allLoops.length > 0 && React.createElement('div', {
        style: {
          position: 'absolute', bottom: '60px', left: '12px', zIndex: 5,
          background: 'rgba(255,255,255,0.96)', border: `1px solid ${t.surface.border}`,
          borderRadius: t.radius.md, padding: '8px 12px', fontSize: t.fontSize.xs,
          boxShadow: t.shadow.sm,
        },
      },
        React.createElement('div', { style: { fontWeight: t.fontWeight.semibold, marginBottom: '6px', color: '#555' } }, 'Feedback Loops'),
        React.createElement('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
          ...allLoops.map(loop =>
            React.createElement('span', {
              key: loop.id,
              onMouseEnter: () => setHoveredLoopId(loop.id),
              onMouseLeave: () => setHoveredLoopId(null),
              style: {
                padding: '2px 8px', borderRadius: t.radius.full, cursor: 'default',
                background: loop.type === 'R' ? '#EAFAF1' : '#FEF9E7',
                color:      loop.type === 'R' ? t.success  : t.warning,
                border:     `1px solid ${loop.type === 'R' ? t.success : t.warning}`,
                fontWeight: t.fontWeight.semibold, fontSize: '11px',
              },
            }, loop.label),
          ),
        ),
      ),
    ),

    // ── Inspector ────────────────────────────────────────────────────────────
    React.createElement('div', {
      style: { width: '300px', borderLeft: `1px solid ${t.surface.border}`, overflowY: 'auto', background: t.surface.panel },
    },
      React.createElement(InspectorPanel, { selectedId, selectedType, model, onChange }),
    ),
  );
}
