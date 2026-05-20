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

const d = t.dark;

const NODE_TYPES = {
  stock: StockNode,
  flow: FlowNode,
  auxiliary: AuxiliaryNode,
  constant: ConstantNode,
  tableFunction: TableFunctionNode,
};
const EDGE_TYPES = { causalLink: CausalLinkEdge };

function autoPosition(kind, index) {
  const p = { stock: { y: 220, xBase: 100, xStep: 220 }, flow: { y: 220, xBase: 220, xStep: 220 }, auxiliary: { y: 420, xBase: 100, xStep: 180 }, constant: { y: 560, xBase: 100, xStep: 180 }, tableFunction: { y: 420, xBase: 300, xStep: 180 } }[kind] || { y: 300, xBase: 100, xStep: 180 };
  return { x: p.xBase + index * p.xStep, y: p.y };
}

export function buildGraphFromModel(model) {
  const gn = model.graph?.nodes || {};
  const nodes = [], edges = [];

  (model.stocks || []).forEach((s, i) => nodes.push({ id: s.id, type: 'stock', position: gn[s.id] || autoPosition('stock', i), data: { ...s } }));

  (model.flows || []).forEach((f, i) => {
    const stocks = model.stocks || [];
    const si = f.sourceStockId ? stocks.findIndex(s => s.id === f.sourceStockId) : -1;
    const di = f.destStockId   ? stocks.findIndex(s => s.id === f.destStockId)   : -1;
    let def;
    if (si >= 0 && di >= 0) {
      const sp = gn[f.sourceStockId] || autoPosition('stock', si);
      const dp = gn[f.destStockId]   || autoPosition('stock', di);
      def = { x: (sp.x + dp.x) / 2, y: (sp.y + dp.y) / 2 - 60 };
    } else { def = autoPosition('flow', i); }
    nodes.push({ id: f.id, type: 'flow', position: gn[f.id] || def, data: { ...f } });
    if (f.sourceStockId) edges.push({ id: `e-${f.sourceStockId}-${f.id}`, source: f.sourceStockId, target: f.id, style: { stroke: '#3D5166', strokeWidth: 2 } });
    if (f.destStockId)   edges.push({ id: `e-${f.id}-${f.destStockId}`, source: f.id, target: f.destStockId, style: { stroke: '#3D5166', strokeWidth: 2 } });
  });

  (model.auxiliaries    || []).forEach((a, i)  => nodes.push({ id: a.id,  type: 'auxiliary',     position: gn[a.id]  || autoPosition('auxiliary',    i), data: { ...a }  }));
  (model.constants      || []).forEach((c, i)  => nodes.push({ id: c.id,  type: 'constant',      position: gn[c.id]  || autoPosition('constant',     i), data: { ...c }  }));
  (model.tableFunctions || []).forEach((tf, i) => nodes.push({ id: tf.id, type: 'tableFunction', position: gn[tf.id] || autoPosition('tableFunction', i), data: { ...tf } }));

  (model.causalLinks || []).forEach(l => edges.push({ id: l.id, source: l.fromId, target: l.toId, type: 'causalLink', data: { polarity: l.polarity, onTogglePolarity: null } }));

  return { nodes, edges };
}

function structureKey(model) {
  return [
    ...(model.stocks        || []).map(s  => `s:${s.id}:${s.name}`),
    ...(model.flows         || []).map(f  => `f:${f.id}:${f.name}:${f.sourceStockId}:${f.destStockId}`),
    ...(model.auxiliaries   || []).map(a  => `a:${a.id}:${a.name}`),
    ...(model.constants     || []).map(c  => `c:${c.id}:${c.name}:${c.value}`),
    ...(model.tableFunctions|| []).map(tf => `tf:${tf.id}:${tf.name}`),
    ...(model.causalLinks   || []).map(l  => `l:${l.id}:${l.polarity}`),
  ].join('|');
}

let _idCounter = 0;
function uid(prefix) { return `${prefix}_${Date.now()}_${_idCounter++}`; }

// ── Node palette button ────────────────────────────────────────────────────────
function PaletteBtn({ label, color, onClick }) {
  const [hov, setHov] = useState(false);
  return React.createElement('button', {
    onClick,
    onMouseEnter: () => setHov(true),
    onMouseLeave: () => setHov(false),
    style: {
      display: 'block', width: '100%', padding: '8px 12px',
      background: hov ? color + '22' : 'transparent',
      border: `1px solid ${color}`,
      borderRadius: t.radius.md,
      color: color, fontSize: t.fontSize.sm,
      fontWeight: t.fontWeight.semibold,
      cursor: 'pointer', textAlign: 'left',
      marginBottom: t.space.xs,
      transition: 'background 0.12s',
    },
  }, label);
}

export default function VisualDesigner({ model, onChange }) {
  const initial = useMemo(() => buildGraphFromModel(model), []); // eslint-disable-line
  const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
  const [selectedId,   setSelectedId]   = useState(null);
  const [selectedType, setSelectedType] = useState(null);
  const [hoveredLoopId, setHoveredLoopId] = useState(null);

  // Sync with Forms Editor changes
  const sk = structureKey(model);
  useEffect(() => {
    const { nodes: n, edges: e } = buildGraphFromModel(model);
    setNodes(n); setEdges(e);
  }, [sk]); // eslint-disable-line

  const loops    = useMemo(() => detectLoops(model), [model]);
  const allLoops = [...loops.reinforcing, ...loops.balancing];
  const hovLoop  = allLoops.find(l => l.id === hoveredLoopId);
  const hilited  = hovLoop ? new Set(hovLoop.nodeIds) : new Set();

  function getNodeType(id) {
    if ((model.stocks        || []).find(x => x.id === id)) return 'stock';
    if ((model.flows         || []).find(x => x.id === id)) return 'flow';
    if ((model.auxiliaries   || []).find(x => x.id === id)) return 'auxiliary';
    if ((model.constants     || []).find(x => x.id === id)) return 'constant';
    if ((model.tableFunctions|| []).find(x => x.id === id)) return 'tableFunction';
    return null;
  }

  const onNodeClick    = useCallback((_, node) => { setSelectedId(node.id); setSelectedType(getNodeType(node.id)); }, [model]);
  const onPaneClick    = useCallback(() => { setSelectedId(null); setSelectedType(null); }, []);
  const onNodeDragStop = useCallback((_, node) => {
    onChange({ ...model, graph: { ...(model.graph || {}), nodes: { ...(model.graph?.nodes || {}), [node.id]: { x: node.position.x, y: node.position.y } } } });
  }, [model, onChange]);

  const onNodesDelete = useCallback((del) => {
    let u = { ...model };
    for (const node of del) {
      const id = node.id;
      u = { ...u,
        stocks:         (u.stocks        || []).filter(s  => s.id  !== id),
        flows:          (u.flows         || []).filter(f  => f.id  !== id).map(f => ({ ...f, sourceStockId: f.sourceStockId === id ? null : f.sourceStockId, destStockId: f.destStockId === id ? null : f.destStockId })),
        auxiliaries:    (u.auxiliaries   || []).filter(a  => a.id  !== id),
        constants:      (u.constants     || []).filter(c  => c.id  !== id),
        tableFunctions: (u.tableFunctions|| []).filter(tf => tf.id !== id),
        causalLinks:    (u.causalLinks   || []).filter(l  => l.fromId !== id && l.toId !== id),
        graph: { ...(u.graph || {}), nodes: Object.fromEntries(Object.entries(u.graph?.nodes || {}).filter(([k]) => k !== id)) },
      };
    }
    onChange(u);
  }, [model, onChange]);

  const onConnect = useCallback(({ source, target }) => {
    const isFlow  = (model.flows  || []).find(f => f.id === source);
    const isDest  = (model.stocks || []).find(s => s.id === target);
    const isSrc   = (model.stocks || []).find(s => s.id === source);
    const isFlowT = (model.flows  || []).find(f => f.id === target);
    if      (isFlow && isDest)  onChange({ ...model, flows: (model.flows || []).map(f => f.id === source ? { ...f, destStockId:   target } : f) });
    else if (isSrc  && isFlowT) onChange({ ...model, flows: (model.flows || []).map(f => f.id === target ? { ...f, sourceStockId: source } : f) });
    else onChange({ ...model, causalLinks: [...(model.causalLinks || []), { id: uid('cl'), fromId: source, toId: target, polarity: '+' }] });
  }, [model, onChange]);

  function togglePolarity(linkId, newPolarity) {
    onChange({ ...model, causalLinks: (model.causalLinks || []).map(l => l.id === linkId ? { ...l, polarity: newPolarity } : l) });
  }

  // ── Add from palette ──────────────────────────────────────────────────────
  function addNode(kind) {
    const existing = (model[kind === 'stock' ? 'stocks' : kind === 'flow' ? 'flows' : kind === 'auxiliary' ? 'auxiliaries' : kind === 'constant' ? 'constants' : 'tableFunctions'] || []);
    const n = existing.length;
    const pos = autoPosition(kind, n);
    const id  = uid(kind[0]);
    let updated = { ...model };
    if (kind === 'stock')         updated.stocks         = [...(model.stocks        || []), { id, name: `Stock ${n + 1}`,         units: '', initialEquation: '0', nonNegative: false, description: '' }];
    if (kind === 'flow')          updated.flows          = [...(model.flows         || []), { id, name: `Flow ${n + 1}`,          units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '' }];
    if (kind === 'auxiliary')     updated.auxiliaries    = [...(model.auxiliaries   || []), { id, name: `Auxiliary ${n + 1}`,     units: '', equation: '0', description: '' }];
    if (kind === 'constant')      updated.constants      = [...(model.constants     || []), { id, name: `Constant ${n + 1}`,      units: '', value: 1, min: null, max: null, description: '' }];
    if (kind === 'tableFunction') updated.tableFunctions = [...(model.tableFunctions|| []), { id, name: `Table ${n + 1}`, inputVariableId: null, outputUnits: '', xyData: [{x:0,y:0},{x:1,y:1}], interpolation: 'linear' }];
    // Store initial position in graph
    updated.graph = { ...(updated.graph || {}), nodes: { ...(updated.graph?.nodes || {}), [id]: pos } };
    onChange(updated);
    // Select the new node
    setTimeout(() => { setSelectedId(id); setSelectedType(kind); }, 50);
  }

  const edgesWithH = edges.map(e => e.type === 'causalLink' ? { ...e, data: { ...e.data, onTogglePolarity: togglePolarity } } : e);
  const styledNodes = nodes.map(n => ({ ...n, style: hilited.has(n.id) ? { filter: 'brightness(0.7)' } : {} }));

  return React.createElement('div', { style: { display: 'flex', height: '100%', minHeight: '500px', background: d.bg } },

    // ── Left palette (mirrors DES Studio) ──────────────────────────────────
    React.createElement('div', {
      style: { width: '140px', borderRight: `1px solid ${d.border}`, padding: t.space.md, background: d.surfaceAlt, display: 'flex', flexDirection: 'column', gap: t.space.xs, flexShrink: 0 },
    },
      React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.sm, letterSpacing: '0.08em', textTransform: 'uppercase' } }, 'Node Palette'),
      React.createElement(PaletteBtn, { label: 'Add Stock',     color: t.sdStock.border,    onClick: () => addNode('stock') }),
      React.createElement(PaletteBtn, { label: 'Add Flow',      color: t.sdFlow.border,     onClick: () => addNode('flow') }),
      React.createElement(PaletteBtn, { label: 'Add Auxiliary', color: t.sdAux.border,      onClick: () => addNode('auxiliary') }),
      React.createElement(PaletteBtn, { label: 'Add Constant',  color: t.sdConstant.border, onClick: () => addNode('constant') }),
      React.createElement(PaletteBtn, { label: 'Add Table',     color: t.sdTable.border,    onClick: () => addNode('tableFunction') }),

      // Loop overlay
      allLoops.length > 0 && React.createElement('div', { style: { marginTop: 'auto', paddingTop: t.space.md, borderTop: `1px solid ${d.border}` } },
        React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.xs, letterSpacing: '0.08em', textTransform: 'uppercase' } }, 'Loops'),
        ...allLoops.map(loop =>
          React.createElement('div', {
            key: loop.id,
            onMouseEnter: () => setHoveredLoopId(loop.id),
            onMouseLeave: () => setHoveredLoopId(null),
            style: {
              padding: '3px 8px', borderRadius: t.radius.sm, cursor: 'default', marginBottom: '2px',
              background: loop.type === 'R' ? d.success + '22' : d.warning + '22',
              color: loop.type === 'R' ? d.success : d.warning,
              border: `1px solid ${loop.type === 'R' ? d.success : d.warning}44`,
              fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.xs,
            },
          }, loop.label + (loop.type === 'R' ? ' (R)' : ' (B)')),
        ),
      ),
    ),

    // ── Canvas ─────────────────────────────────────────────────────────────
    React.createElement('div', { style: { flex: 1, position: 'relative' } },
      React.createElement(ReactFlow, {
        nodes: styledNodes, edges: edgesWithH,
        nodeTypes: NODE_TYPES, edgeTypes: EDGE_TYPES,
        onNodesChange, onEdgesChange, onConnect,
        onNodeClick, onPaneClick, onNodeDragStop, onNodesDelete,
        fitView: true, fitViewOptions: { padding: 0.2 },
        style: { background: d.bg },
      },
        React.createElement(Background, { color: d.border, gap: 20, variant: 'dots' }),
        React.createElement(Controls, { style: { background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md } }),
        React.createElement(MiniMap, {
          style: { background: d.surface, border: `1px solid ${d.border}` },
          nodeColor: n => ({ stock: t.sdStock.border, flow: t.sdFlow.border, auxiliary: t.sdAux.border, constant: t.sdConstant.border, tableFunction: t.sdTable.border }[n.type] || '#555'),
        }),
      ),
      nodes.length === 0 && React.createElement('div', {
        style: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', color: d.textMuted, fontSize: t.fontSize.sm },
      }, 'Click a button in the Node Palette to add variables, or use the Forms Editor'),
    ),

    // ── Inspector ───────────────────────────────────────────────────────────
    React.createElement('div', {
      style: { width: '280px', borderLeft: `1px solid ${d.border}`, overflowY: 'auto', background: d.surfaceAlt },
    },
      React.createElement(InspectorPanel, { selectedId, selectedType, model, onChange }),
    ),
  );
}
