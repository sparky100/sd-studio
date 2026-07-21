import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { ReactFlow, Background, Controls, MiniMap, useNodesState, useEdgesState } from '@xyflow/react';
import StockNode from './nodes/StockNode.jsx';
import FlowNode from './nodes/FlowNode.jsx';
import AuxiliaryNode from './nodes/AuxiliaryNode.jsx';
import ConstantNode from './nodes/ConstantNode.jsx';
import TableFunctionNode from './nodes/TableFunctionNode.jsx';
import AnnotationNode from './nodes/AnnotationNode.jsx';
import CausalLinkEdge from './edges/CausalLinkEdge.jsx';
import InspectorPanel from './InspectorPanel.jsx';
import ContextMenu from './ContextMenu.jsx';
import VariableExplorer from './VariableExplorer.jsx';
import { detectLoops } from '../../engine/loops.js';
import { computeAutoLayout } from './autoLayout.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';

const NODE_TYPES = {
  stock: StockNode,
  flow: FlowNode,
  auxiliary: AuxiliaryNode,
  constant: ConstantNode,
  tableFunction: TableFunctionNode,
  annotation: AnnotationNode,
};
const EDGE_TYPES = { causalLink: CausalLinkEdge };

const LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions', annotation: 'annotations' };

// A function (not a module-scope constant) because sd* node colors are
// theme-dependent — see docs/decisions and ThemeContext.jsx's sdNodeColors.
function paletteItems(d) {
  return [
    { kind: 'stock',         label: 'Add Stock',      icon: '▭',  color: d.sdStock.border },
    { kind: 'flow',          label: 'Add Flow',       icon: '▶',  color: d.sdFlow.border },
    { kind: 'auxiliary',     label: 'Add Auxiliary',  icon: '◯',  color: d.sdAux.border },
    { kind: 'constant',      label: 'Add Constant',   icon: '⊙',  color: d.sdConstant.border },
    { kind: 'tableFunction', label: 'Add Table',      icon: '📈', color: d.sdTable.border },
    { kind: 'annotation',    label: 'Add Note',       icon: '📝', color: t.warning },
  ];
}

function autoPosition(kind, index) {
  const p = { stock: { y: 220, xBase: 100, xStep: 220 }, flow: { y: 220, xBase: 220, xStep: 220 }, auxiliary: { y: 420, xBase: 100, xStep: 180 }, constant: { y: 560, xBase: 100, xStep: 180 }, tableFunction: { y: 420, xBase: 300, xStep: 180 }, annotation: { y: 40, xBase: 100, xStep: 200 } }[kind] || { y: 300, xBase: 100, xStep: 180 };
  return { x: p.xBase + index * p.xStep, y: p.y };
}

export function buildGraphFromModel(model) {
  const gn = model.graph?.nodes || {};
  const savedHandles = model.graph?.edgeHandles || {};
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
    if (f.sourceStockId) {
      const sh = savedHandles[`src-${f.id}`] || {};
      edges.push({ id: `e-${f.sourceStockId}-${f.id}`, source: f.sourceStockId, target: f.id, sourceHandle: sh.sourceHandle || 'right', targetHandle: sh.targetHandle || 'left', reconnectable: true, style: { stroke: '#ff4444', strokeWidth: 3 } });
    }
    if (f.destStockId) {
      const sh = savedHandles[`dst-${f.id}`] || {};
      edges.push({ id: `e-${f.id}-${f.destStockId}`, source: f.id, target: f.destStockId, sourceHandle: sh.sourceHandle || 'right', targetHandle: sh.targetHandle || 'left', reconnectable: true, style: { stroke: '#ff4444', strokeWidth: 3 } });
    }
  });

  (model.auxiliaries    || []).forEach((a, i)  => nodes.push({ id: a.id,  type: 'auxiliary',     position: gn[a.id]  || autoPosition('auxiliary',    i), data: { ...a }  }));
  (model.constants      || []).forEach((c, i)  => nodes.push({ id: c.id,  type: 'constant',      position: gn[c.id]  || autoPosition('constant',     i), data: { ...c }  }));
  (model.tableFunctions || []).forEach((tf, i) => nodes.push({ id: tf.id, type: 'tableFunction', position: gn[tf.id] || autoPosition('tableFunction', i), data: { ...tf } }));
  (model.annotations    || []).forEach((an, i) => nodes.push({ id: an.id, type: 'annotation',    position: gn[an.id] || autoPosition('annotation',   i), data: { ...an } }));

  (model.causalLinks || []).forEach(l => {
    const sh = savedHandles[l.id] || {};
    edges.push({ id: l.id, source: l.fromId, target: l.toId, sourceHandle: sh.sourceHandle, targetHandle: sh.targetHandle, type: 'causalLink', reconnectable: true, data: { polarity: l.polarity, onTogglePolarity: null } });
  });

  return { nodes, edges };
}

// Scrubbed value per node id at a given recorded time-step index — powers
// the value badge on Stock/Flow/Auxiliary nodes in the "Replay" tab.
// Subscripted (array) outputs are skipped (a per-element value can't be
// shown as one badge) rather than guessed at. See
// docs/decisions/ADR-010-canvas-replay.md.
export function computeScrubValues(simulationResult, scrubIndex) {
  const values = {};
  if (!simulationResult?.timeSeries) return values;
  for (const [id, series] of Object.entries(simulationResult.timeSeries)) {
    const v = series[scrubIndex];
    if (typeof v === 'number') values[id] = v;
  }
  return values;
}

// Trailing window of recent values per node id — used for the inline
// sparkline on each node in the Replay tab. Subscripted (array) outputs
// are skipped (same guard as computeScrubValues).
export function computeScrubHistory(simulationResult, scrubIndex, windowSize = 40) {
  const history = {};
  if (!simulationResult?.timeSeries) return history;
  for (const [id, series] of Object.entries(simulationResult.timeSeries)) {
    if (series.length === 0) continue;
    const end = Math.min(scrubIndex + 1, series.length);
    const start = Math.max(0, end - windowSize);
    const slice = [];
    for (let i = start; i < end; i++) {
      const v = series[i];
      if (typeof v === 'number') slice.push(v);
    }
    if (slice.length >= 2) history[id] = slice;
  }
  return history;
}

// Node ids to dim when a sector filter is active — every variable that is
// NOT a member of activeSectorId. Purely a canvas display aid; the engine
// never reads sectorId. See docs/decisions/ADR-007-sectors.md.
export function computeSectorFiltered(model, activeSectorId) {
  if (!activeSectorId) return new Set();
  const all = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  return new Set(all.filter(v => v.sectorId !== activeSectorId).map(v => v.id));
}

function structureKey(model) {
  return [
    ...(model.stocks        || []).map(s  => `s:${s.id}:${s.name}`),
    ...(model.flows         || []).map(f  => `f:${f.id}:${f.name}:${f.sourceStockId}:${f.destStockId}`),
    ...(model.auxiliaries   || []).map(a  => `a:${a.id}:${a.name}`),
    ...(model.constants     || []).map(c  => `c:${c.id}:${c.name}:${c.value}`),
    ...(model.tableFunctions|| []).map(tf => `tf:${tf.id}:${tf.name}`),
    ...(model.causalLinks   || []).map(l  => `l:${l.id}:${l.polarity}`),
    ...(model.annotations   || []).map(an => `an:${an.id}:${an.text}:${an.color}`),
  ].join('|');
}

let _idCounter = 0;
function uid(prefix) { return `${prefix}_${Date.now()}_${_idCounter++}`; }

// ── Floating node-palette button ──────────────────────────────────────────────
function PaletteBtn({ label, icon, color, onClick, kind }) {
  const [hov, setHov] = useState(false);
  return React.createElement('button', {
    draggable: true,
    onClick,
    onMouseEnter: () => setHov(true),
    onMouseLeave: () => setHov(false),
    onDragStart: e => { e.dataTransfer.setData('text/plain', kind); e.dataTransfer.effectAllowed = 'copy'; },
    title: label,
    'aria-label': label,
    style: {
      width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: hov ? color + '30' : color + '12',
      border: `2px solid ${hov ? color : color + '35'}`,
      borderRadius: t.radius.md,
      color, fontSize: '16px', fontWeight: t.fontWeight.semibold,
      cursor: 'grab', transition: 'all 0.12s',
      pointerEvents: 'auto',
    },
  }, icon);
}

// Small pill/tab button that collapses/expands a floating panel — kept
// separate from the panel content so it stays visible (and tappable) in
// both the open and collapsed state.
function CollapseToggle({ open, onClick, label, icon }) {
  const { C: d } = useTheme();
  return React.createElement('button', {
    onClick, title: label, 'aria-label': label, 'aria-expanded': open,
    style: {
      width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
      color: d.textMuted, fontSize: '15px', cursor: 'pointer', boxShadow: t.shadow.sm, flexShrink: 0,
      pointerEvents: 'auto',
    },
  }, icon);
}

export default function VisualDesigner({ model, onChange, simulationResult = null, scrubIndex = null, showSparklines = false, onSwitchToForms, readOnly = false }) {
  const { C: d } = useTheme();
  const items = paletteItems(d);
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const isTablet = useMediaQuery(`(max-width: ${t.breakpoints.tablet}px)`);
  const initial = useMemo(() => buildGraphFromModel(model), []); // eslint-disable-line
  const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
  const [selectedId,   setSelectedId]   = useState(null);
  const [selectedType, setSelectedType] = useState(null);
  const [hoveredLoopId, setHoveredLoopId] = useState(null);
  const [activeSectorId, setActiveSectorId] = useState(null);
  const [rfInstance, setRfInstance] = useState(null);
  const [paneMenu, setPaneMenu] = useState(null); // { x, y, flowPos }
  const [nodeMenu, setNodeMenu] = useState(null); // { x, y, nodeId, nodeType }
  // Palette starts collapsed on phones to save canvas space; open elsewhere.
  // Lazy initializer only reads isMobile once, on mount — resizing the
  // window afterwards never fights a deliberate user toggle.
  const [paletteOpen, setPaletteOpen] = useState(() => !isMobile);
  // Inspector: a persistent collapsible sidebar on tablet/desktop, but a
  // fixed bottom sheet on phones (a 280px sidebar would eat most of a
  // phone-width screen) that opens automatically on node selection instead.
  const [inspectorOpen, setInspectorOpen] = useState(true);
  // Causal-link arrows are dense on any model with a handful of variables
  // (auto-synced from every equation reference — see equationCausalLinks.js)
  // and none of the layout code knows about them, so they're a purely
  // visual overlay you can switch off to read the stock-flow structure
  // clean, same as Vensim's causal-arrow visibility toggle.
  const [showCausalLinks, setShowCausalLinks] = useState(true);
  const [focusNodeId, setFocusNodeId] = useState(null);
  const [visibleTypes, setVisibleTypes] = useState(() => new Set(readOnly ? ['stock', 'flow'] : ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction']));

  function deselect() { setSelectedId(null); setSelectedType(null); }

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

  // Sector filter — dims every node that isn't a member of the active
  // sector. Purely a canvas display aid, zero model/engine impact.
  // See docs/decisions/ADR-007-sectors.md.
  const sectors = model.sectors || [];
  const sectorFiltered = useMemo(() => computeSectorFiltered(model, activeSectorId), [model, activeSectorId]);
  const scrubValues  = useMemo(() => computeScrubValues(simulationResult, scrubIndex), [simulationResult, scrubIndex]);
  // Skip the windowing/slicing work entirely when sparklines are off (the
  // toggle now lives in TimeScrubber, alongside play/pause/speed, since
  // replay is rendered directly on this canvas rather than a separate tab).
  const scrubHistory = useMemo(() => (showSparklines ? computeScrubHistory(simulationResult, scrubIndex) : {}), [simulationResult, scrubIndex, showSparklines]);
  // Global min/max per variable across the entire run — stable reference for
  // tank fill levels (not affected by the rolling scrub window).
  const globalRange = useMemo(() => {
    if (!simulationResult?.timeSeries) return {};
    const ranges = {};
    for (const [id, series] of Object.entries(simulationResult.timeSeries)) {
      const valid = series.filter(v => typeof v === 'number');
      if (valid.length > 0) ranges[id] = { min: Math.min(...valid), max: Math.max(...valid) };
    }
    return ranges;
  }, [simulationResult]);

  // Focus mode: compute the set of node ids directly connected to the
  // focused node (via flow pipes or causal links), including the node itself.
  const focusNeighbors = useMemo(() => {
    if (!focusNodeId) return null;
    const ids = new Set([focusNodeId]);
    for (const e of edges) {
      if (e.source === focusNodeId) ids.add(e.target);
      if (e.target === focusNodeId) ids.add(e.source);
    }
    return ids;
  }, [focusNodeId, edges]);

  // Escape exits focus mode
  useEffect(() => {
    if (!focusNodeId) return;
    function onKey(e) { if (e.key === 'Escape') setFocusNodeId(null); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusNodeId]);

  // Toggle node type visibility
  function toggleType(kind) {
    setVisibleTypes(prev => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind); else next.add(kind);
      return next;
    });
  }

  function getNodeType(id) {
    if ((model.stocks        || []).find(x => x.id === id)) return 'stock';
    if ((model.flows         || []).find(x => x.id === id)) return 'flow';
    if ((model.auxiliaries   || []).find(x => x.id === id)) return 'auxiliary';
    if ((model.constants     || []).find(x => x.id === id)) return 'constant';
    if ((model.tableFunctions|| []).find(x => x.id === id)) return 'tableFunction';
    if ((model.annotations   || []).find(x => x.id === id)) return 'annotation';
    return null;
  }

  const onNodeClick    = useCallback((_, node) => { setSelectedId(node.id); setSelectedType(getNodeType(node.id)); }, [model]);
  const onPaneClick    = useCallback(() => { deselect(); setPaneMenu(null); setNodeMenu(null); }, []);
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
        annotations:    (u.annotations   || []).filter(an => an.id !== id),
        causalLinks:    (u.causalLinks   || []).filter(l  => l.fromId !== id && l.toId !== id),
        graph: { ...(u.graph || {}), nodes: Object.fromEntries(Object.entries(u.graph?.nodes || {}).filter(([k]) => k !== id)) },
      };
    }
    onChange(u);
  }, [model, onChange]);

  const onConnect = useCallback(({ source, target, sourceHandle, targetHandle }) => {
    // A self-loop causal link (dragged from a node's own handle back onto
    // itself) degenerates to a zero-length dot under floating-edge routing
    // (CausalLinkEdge.jsx) since both ends resolve to the same node center.
    if (source === target) return;
    const isFlow  = (model.flows  || []).find(f => f.id === source);
    const isDest  = (model.stocks || []).find(s => s.id === target);
    const isSrc   = (model.stocks || []).find(s => s.id === source);
    const isFlowT = (model.flows  || []).find(f => f.id === target);
    let updated = { ...model };
    let handleKey;
    if      (isFlow && isDest)  { handleKey = `dst-${source}`; updated = { ...updated, flows: (model.flows || []).map(f => f.id === source ? { ...f, destStockId: target } : f) }; }
    else if (isSrc  && isFlowT) { handleKey = `src-${target}`; updated = { ...updated, flows: (model.flows || []).map(f => f.id === target ? { ...f, sourceStockId: source } : f) }; }
    else { const linkId = uid('cl'); handleKey = linkId; updated = { ...updated, causalLinks: [...(model.causalLinks || []), { id: linkId, fromId: source, toId: target, polarity: '+' }] }; }
    if (sourceHandle || targetHandle) {
      updated = { ...updated, graph: { ...(updated.graph || {}), edgeHandles: { ...(updated.graph?.edgeHandles || {}), [handleKey]: { sourceHandle, targetHandle } } } };
    }
    onChange(updated);
  }, [model, onChange]);

  function togglePolarity(linkId, newPolarity) {
    onChange({ ...model, causalLinks: (model.causalLinks || []).map(l => l.id === linkId ? { ...l, polarity: newPolarity } : l) });
  }

  // ── Add from palette / context menu ───────────────────────────────────────
  function addNode(kind, posOverride) {
    const listKey = LIST_KEY[kind];
    const existing = model[listKey] || [];
    const n = existing.length;
    const pos = posOverride || autoPosition(kind, n);
    const id  = uid(kind[0]);
    let updated = { ...model };
    if (kind === 'stock')         updated.stocks         = [...(model.stocks        || []), { id, name: `Stock ${n + 1}`,         units: '', initialEquation: '0', nonNegative: false, description: '' }];
    if (kind === 'flow')          updated.flows          = [...(model.flows         || []), { id, name: `Flow ${n + 1}`,          units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '' }];
    if (kind === 'auxiliary')     updated.auxiliaries    = [...(model.auxiliaries   || []), { id, name: `Auxiliary ${n + 1}`,     units: '', equation: '0', description: '' }];
    if (kind === 'constant')      updated.constants      = [...(model.constants     || []), { id, name: `Constant ${n + 1}`,      units: '', value: 1, min: null, max: null, description: '' }];
    if (kind === 'tableFunction') updated.tableFunctions = [...(model.tableFunctions|| []), { id, name: `Table ${n + 1}`, inputVariableId: null, outputUnits: '', xyData: [{x:0,y:0},{x:1,y:1}], interpolation: 'linear' }];
    if (kind === 'annotation')    updated.annotations    = [...(model.annotations   || []), { id, text: '', color: null }];
    // Store initial position in graph
    updated.graph = { ...(updated.graph || {}), nodes: { ...(updated.graph?.nodes || {}), [id]: pos } };
    onChange(updated);
    // Select the new node
    setTimeout(() => { setSelectedId(id); setSelectedType(kind); }, 50);
  }

  function duplicateNode(id, kind) {
    const listKey = LIST_KEY[kind];
    const item = (model[listKey] || []).find(x => x.id === id);
    if (!item) return;
    const newId = uid(kind[0]);
    const clone = kind === 'annotation' ? { ...item, id: newId } : { ...item, id: newId, name: `${item.name} copy` };
    const origPos = model.graph?.nodes?.[id] || autoPosition(kind, (model[listKey] || []).length);
    const newPos = { x: origPos.x + 30, y: origPos.y + 30 };
    let updated = { ...model, [listKey]: [...(model[listKey] || []), clone] };
    updated.graph = { ...(updated.graph || {}), nodes: { ...(updated.graph?.nodes || {}), [newId]: newPos } };
    onChange(updated);
    setTimeout(() => { setSelectedId(newId); setSelectedType(kind); }, 50);
  }

  function renameNode(id, kind, newName) {
    const listKey = LIST_KEY[kind];
    if (!listKey) return;
    onChange({ ...model, [listKey]: (model[listKey] || []).map(x => x.id === id ? { ...x, name: newName } : x) });
  }

  function onPaneContextMenu(event) {
    event.preventDefault();
    const flowPos = rfInstance ? rfInstance.screenToFlowPosition({ x: event.clientX, y: event.clientY }) : { x: 100, y: 100 };
    setNodeMenu(null);
    setPaneMenu({ x: event.clientX, y: event.clientY, flowPos });
  }

  function onNodeContextMenu(event, node) {
    event.preventDefault();
    setPaneMenu(null);
    setNodeMenu({ x: event.clientX, y: event.clientY, nodeId: node.id, nodeType: getNodeType(node.id) });
  }

  const onReconnect = useCallback(({ edge, source, target, sourceHandle, targetHandle }) => {
    const link = (model.causalLinks || []).find(l => l.id === edge.id);
    let updated = { ...model };
    let handleKey;
    if (link) {
      handleKey = edge.id;
      updated = { ...updated, causalLinks: (model.causalLinks || []).map(l => l.id === edge.id ? { ...l, fromId: source, toId: target } : l) };
    } else {
      // Stock-flow pipe reconnect — determine direction from source/target types
      const srcIsStock = (model.stocks || []).find(s => s.id === source);
      const tgtIsFlow  = (model.flows  || []).find(f => f.id === target);
      const srcIsFlow  = (model.flows  || []).find(f => f.id === source);
      const tgtIsStock = (model.stocks || []).find(s => s.id === target);
      if (srcIsStock && tgtIsFlow) {
        handleKey = `src-${target}`;
        updated = { ...updated, flows: (model.flows || []).map(f => f.id === target ? { ...f, sourceStockId: source } : f) };
      } else if (srcIsFlow && tgtIsStock) {
        handleKey = `dst-${source}`;
        updated = { ...updated, flows: (model.flows || []).map(f => f.id === source ? { ...f, destStockId: target } : f) };
      }
    }
    if (handleKey && (sourceHandle || targetHandle)) {
      updated = { ...updated, graph: { ...(updated.graph || {}), edgeHandles: { ...(updated.graph?.edgeHandles || {}), [handleKey]: { sourceHandle, targetHandle } } } };
    }
    onChange(updated);
  }, [model, onChange]);

  function onDragOver(event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function onDrop(event) {
    event.preventDefault();
    const kind = event.dataTransfer.getData('text/plain');
    if (!kind || !LIST_KEY[kind]) return;
    const flowPos = rfInstance ? rfInstance.screenToFlowPosition({ x: event.clientX, y: event.clientY }) : { x: 100, y: 100 };
    addNode(kind, flowPos);
  }

  function updateAnnotation(id, patch) {
    onChange({ ...model, annotations: (model.annotations || []).map(an => an.id === id ? { ...an, ...patch } : an) });
  }

  function handleAutoLayout() {
    const positions = computeAutoLayout(
      nodes.map(n => ({ id: n.id })),
      edges.filter(e => e.type !== 'causalLink').map(e => ({ source: e.source, target: e.target })),
    );
    onChange({ ...model, graph: { ...(model.graph || {}), nodes: { ...(model.graph?.nodes || {}), ...positions } } });
    setNodes(ns => ns.map(n => (positions[n.id] ? { ...n, position: positions[n.id] } : n)));
  }

  const visibleNodeIds = new Set([
    ...nodes.filter(n => visibleTypes.has(n.type) || n.type === 'annotation').map(n => n.id),
  ]);
  const edgesWithH = edges
    .filter(e => showCausalLinks || e.type !== 'causalLink')
    .filter(e => !focusNodeId || focusNeighbors?.has(e.source) && focusNeighbors?.has(e.target))
    .filter(e => focusNodeId || (visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)))
    .map(e => e.type === 'causalLink'
      ? { ...e, data: { ...e.data, onTogglePolarity: togglePolarity } }
      : e);
  const causalLinkCount = edges.filter(e => e.type === 'causalLink').length;
  const styledNodes = nodes
    .filter(n => focusNodeId || visibleNodeIds.has(n.id))
    .map(n => ({
      ...n,
      data: n.type === 'annotation'
        ? { ...n.data, onTextChange: text => updateAnnotation(n.id, { text }), onColorChange: color => updateAnnotation(n.id, { color }) }
        : { ...n.data, onRename: name => renameNode(n.id, n.type, name), scrubValue: scrubValues[n.id], scrubHistory: scrubHistory[n.id] || [], scrubMin: globalRange[n.id]?.min, scrubMax: globalRange[n.id]?.max },
      style: {
        ...(readOnly ? { minWidth: '140px', minHeight: '70px' } : {}),
        ...(focusNodeId && !focusNeighbors?.has(n.id) ? { opacity: 0.08, pointerEvents: 'none' } : {}),
        ...(hilited.has(n.id) ? { filter: 'brightness(0.7)' } : {}),
        ...(sectorFiltered.has(n.id) ? { opacity: 0.25 } : {}),
      },
    }));

  return React.createElement('div', { style: { display: 'flex', height: '100%', minHeight: '500px', background: d.bg } },

    // ── Canvas (with floating palette + loops panel) ────────────────────────
    React.createElement('div', { style: { flex: 1, position: 'relative' } },

      // Variable Explorer — hidden in read-only mode (Run Diagram view)
      !readOnly && React.createElement(VariableExplorer, {
        model, visibleTypes, onToggleType: toggleType,
        onSelect: (id, kind) => { setSelectedId(id); setSelectedType(kind); },
        onAdd: addNode,
        scrubValues,
        onAutoLayout: nodes.length > 1 ? handleAutoLayout : null,
        onClearFocus: focusNodeId ? () => setFocusNodeId(null) : null,
        hasAutoLayout: nodes.length > 1,
        hasFocus: !!focusNodeId,
      }),

      // Floating loop/causal-link overlay — hidden in read-only mode (Run
      // Diagram view). Auto-synced causal links can pile up fast on a model
      // with more than a few cross-referencing equations, so this checkbox
      // is the escape hatch: switch the whole overlay off to read the
      // physical stock-flow structure clearly.
      !readOnly && (allLoops.length > 0 || causalLinkCount > 0) && React.createElement('div', {
        style: {
          position: 'absolute', top: '12px', right: '12px', zIndex: 10, maxWidth: '200px',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          padding: t.space.sm, boxShadow: t.shadow.md,
        },
      },
        React.createElement('label', {
          style: { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', marginBottom: allLoops.length > 0 ? t.space.xs : 0 },
        },
          React.createElement('input', {
            type: 'checkbox', checked: showCausalLinks, onChange: e => setShowCausalLinks(e.target.checked),
          }),
          React.createElement('span', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.06em', textTransform: 'uppercase' } },
            `Causal links (${causalLinkCount})`),
        ),
        showCausalLinks && causalLinkCount > 0 && React.createElement('div', { style: { fontSize: '10px', color: d.textMuted, lineHeight: 1.4, marginBottom: t.space.xs } },
          'Tap a link\'s ', React.createElement('span', { style: { color: d.success, fontWeight: t.fontWeight.bold } }, '+'), '/', React.createElement('span', { style: { color: d.danger, fontWeight: t.fontWeight.bold } }, '−'),
          ' badge to say whether it increases or decreases the target.'),
        showCausalLinks && allLoops.length > 0 && React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, margin: `${t.space.xs} 0`, letterSpacing: '0.08em', textTransform: 'uppercase' } }, 'Loops'),
        ...(showCausalLinks ? allLoops : []).map(loop =>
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

      // Floating sector filter — hidden in read-only mode
      !readOnly && sectors.length > 0 && React.createElement('div', {
        style: {
          position: 'absolute', top: (allLoops.length > 0 || causalLinkCount > 0) ? '162px' : '12px', right: '12px', zIndex: 10, maxWidth: '200px',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          padding: t.space.sm, boxShadow: t.shadow.md,
        },
      },
        React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.xs, letterSpacing: '0.08em', textTransform: 'uppercase' } }, 'Sectors'),
        ...sectors.map(sec =>
          React.createElement('div', {
            key: sec.id,
            onClick: () => setActiveSectorId(id => id === sec.id ? null : sec.id),
            style: {
              display: 'flex', alignItems: 'center', gap: '6px',
              padding: '3px 8px', borderRadius: t.radius.sm, cursor: 'pointer', marginBottom: '2px',
              background: activeSectorId === sec.id ? sec.color + '33' : 'transparent',
              border: `1px solid ${activeSectorId === sec.id ? sec.color : 'transparent'}`,
              fontSize: t.fontSize.xs, color: d.text,
            },
          },
            React.createElement('span', { style: { width: '8px', height: '8px', borderRadius: '50%', background: sec.color, flexShrink: 0 } }),
            sec.name,
          ),
        ),
        activeSectorId && React.createElement('button', {
          onClick: () => setActiveSectorId(null),
          style: { marginTop: '4px', width: '100%', padding: '3px 6px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: t.fontSize.xs, cursor: 'pointer' },
        }, 'Clear filter'),
      ),

      React.createElement(ReactFlow, {
        nodes: styledNodes, edges: edgesWithH,
        nodeTypes: NODE_TYPES, edgeTypes: EDGE_TYPES,
        onNodesChange, onEdgesChange, onConnect,
        onNodeClick, onPaneClick, onNodeDragStop, onNodesDelete,
        onInit: setRfInstance,
        onPaneContextMenu, onNodeContextMenu,
        onReconnect, onDragOver, onDrop,
        nodesDraggable: !readOnly,
        defaultEdgeOptions: { style: { stroke: '#3D5166', strokeWidth: 2 } },
        fitView: true, fitViewOptions: { padding: 0.2 },
        style: { background: d.bg },
      },
        React.createElement(Background, { color: d.border, gap: 20, variant: 'dots' }),
        // Controls and minimap hidden in read-only mode
        !readOnly && React.createElement(Controls, { style: { background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md } }),
        !isMobile && !readOnly && React.createElement(MiniMap, {
          style: { background: d.surface, border: `1px solid ${d.border}` },
          nodeColor: n => ({ stock: d.sdStock.border, flow: d.sdFlow.border, auxiliary: d.sdAux.border, constant: d.sdConstant.border, tableFunction: d.sdTable.border }[n.type] || '#555'),
        }),
      ),
      nodes.length === 0 && React.createElement('div', {
        style: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', color: d.textMuted, fontSize: t.fontSize.sm, textAlign: 'center', padding: t.space.lg },
      }, paletteOpen ? 'Tap a button in the Node Palette to add variables, or use Define' : 'Open the Node Palette (top-left) to add variables, or use Define'),

      !readOnly && paneMenu && React.createElement(ContextMenu, {
        x: paneMenu.x, y: paneMenu.y, onClose: () => setPaneMenu(null),
        items: [
          ...items.map(item => ({ label: item.label, onClick: () => addNode(item.kind, paneMenu.flowPos) })),
          'divider',
          { label: 'Fit view', onClick: () => rfInstance?.fitView({ padding: 0.2 }) },
          { label: 'Auto-layout', onClick: handleAutoLayout },
        ],
      }),

      !readOnly && nodeMenu && React.createElement(ContextMenu, {
        x: nodeMenu.x, y: nodeMenu.y, onClose: () => setNodeMenu(null),
        items: [
          { label: 'Focus', onClick: () => setFocusNodeId(nodeMenu.nodeId) },
          { label: 'Duplicate', onClick: () => duplicateNode(nodeMenu.nodeId, nodeMenu.nodeType) },
          'divider',
          { label: 'Delete', danger: true, onClick: () => onNodesDelete([{ id: nodeMenu.nodeId }]) },
        ],
      }),

      // Inspector collapse/expand tab — hidden in read-only mode, aligned to top-right
      !readOnly && !isMobile && React.createElement('div', { style: { position: 'absolute', top: '12px', right: '12px', zIndex: 10 } },
        React.createElement(CollapseToggle, {
          open: inspectorOpen, onClick: () => setInspectorOpen(o => !o),
          label: inspectorOpen ? 'Collapse inspector' : 'Expand inspector',
          icon: inspectorOpen ? '›' : '‹',
        }),
      ),
    ),

    // ── Inspector (hidden in read-only mode) ─────────────────────────────────
    readOnly ? null : isMobile
      ? selectedId && React.createElement('div', {
          style: {
            position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: t.zIndex.overlay,
            maxHeight: '60vh', overflowY: 'auto', background: d.surfaceAlt,
            borderTop: `1px solid ${d.border}`, borderTopLeftRadius: t.radius.lg, borderTopRightRadius: t.radius.lg,
            boxShadow: t.shadow.xl,
          },
        },
          React.createElement('div', { style: { display: 'flex', justifyContent: 'center', padding: '8px 0 0' } },
            React.createElement('div', { style: { width: '36px', height: '4px', borderRadius: t.radius.full, background: d.border } }),
          ),
          React.createElement(InspectorPanel, {
            selectedId, selectedType, model, onChange,
            onClose: deselect,
            onDuplicate: (id, kind) => duplicateNode(id, kind),
            onDelete: (id) => { onNodesDelete([{ id }]); deselect(); },
            onSwitchToForms,
            onFocus: setFocusNodeId,
          }),
        )
      // Tablet/desktop: persistent collapsible sidebar (width animates to 0
      // rather than unmounting, so the toggle in the canvas layer above
      // never has to reposition against a resized containing block).
      : React.createElement('div', {
          style: {
            width: inspectorOpen ? (isTablet ? '240px' : '280px') : '0px',
            overflow: 'hidden', transition: 'width 0.15s', flexShrink: 0,
            borderLeft: inspectorOpen ? `1px solid ${d.border}` : 'none',
            background: d.surfaceAlt,
          },
        },
          React.createElement('div', { style: { width: isTablet ? '240px' : '280px', height: '100%', overflowY: 'auto' } },
            React.createElement(InspectorPanel, {
              selectedId, selectedType, model, onChange,
              onClose: selectedId ? deselect : null,
              onDuplicate: (id, kind) => duplicateNode(id, kind),
              onDelete: (id) => { onNodesDelete([{ id }]); deselect(); },
              onSwitchToForms,
              onFocus: setFocusNodeId,
            }),
          ),
        ),
  );
}
