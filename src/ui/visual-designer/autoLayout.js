// Wraps dagre to compute an automatic layout for the canvas graph.
// Purely cosmetic — writes back into model.graph.nodes, the same field
// manual dragging already updates (onNodeDragStop in VisualDesigner.jsx).
// See docs/decisions/ADR-008-auto-layout-and-annotations.md.

import dagre from 'dagre';

const NODE_WIDTH = 140;
const NODE_HEIGHT = 60;

// nodes: [{id}], edges: [{source, target, weight?}] — same shape
// buildGraphFromModel produces, plus an optional per-edge `weight` (defaults
// to 1, dagre's own default) that VisualDesigner.jsx uses to keep the
// stock-flow backbone dominant even once causal links are included in the
// graph — see VisualDesigner.jsx's handleAutoLayout. Returns { [id]: {x, y}
// }. Never throws on an empty, disconnected, or cyclic graph — dagre lays
// out disconnected components independently, and always breaks cycles
// internally before ranking (acyclic.run/undo in dagre's own layout
// pipeline), regardless of the acyclicer option below.
export function computeAutoLayout(nodes, edges, options = {}) {
  const g = new dagre.graphlib.Graph();
  // acyclicer: 'greedy' breaks any cycle (e.g. a reinforcing/balancing
  // causal loop) by reversing its lowest-weight edge(s) rather than
  // whichever edge a DFS traversal happens to hit first — pairs with
  // handleAutoLayout weighting causal links below pipes, so a cycle
  // preferentially breaks a causal link, not the stock-flow backbone. This
  // only affects dagre's internal ranking DAG; the true edge direction is
  // restored afterward and rendering always draws from the model's own
  // fromId/toId regardless.
  g.setGraph({ rankdir: options.rankdir || 'LR', nodesep: 60, ranksep: 100, acyclicer: 'greedy' });
  g.setDefaultEdgeLabel(() => ({}));

  for (const n of nodes) g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const e of edges) {
    if (g.hasNode(e.source) && g.hasNode(e.target)) g.setEdge(e.source, e.target, { weight: e.weight || 1 });
  }

  dagre.layout(g);

  const positions = {};
  for (const n of nodes) {
    const p = g.node(n.id);
    positions[n.id] = { x: Math.round(p.x - NODE_WIDTH / 2), y: Math.round(p.y - NODE_HEIGHT / 2) };
  }
  return positions;
}

const VARIABLE_LIST_KEYS = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];

// Fills in model.graph.nodes positions for any stock/flow/auxiliary/
// constant/table function that doesn't already have one, via
// computeAutoLayout over the model's real topology (pipe edges weighted
// above causal links, same as VisualDesigner.jsx's handleAutoLayout).
// Existing positions are always left untouched -- same "only fill in
// what's missing" semantics as equationCausalLinks.js's
// backfillCausalLinks, and a no-op (returns `model` unchanged, same
// reference) when nothing is missing.
//
// Why this exists: buildGraphFromModel's autoPosition() fallback (used for
// any node with no graph.nodes entry) positions stocks/flows purely by
// each one's own index within model.stocks/model.flows, with no
// coordination between the two -- a flow and the stock it feeds can
// trivially land at the same index and render overlapping. AIDesigner.jsx,
// InterviewDesigner.jsx, and ModelLibrary.jsx's XMILE import all generate/
// merge model content in bulk with no positions at all, so every node
// there falls straight through to that uncoordinated fallback; this is
// the fix, called alongside each of those call sites' existing
// backfillCausalLinks step.
export function backfillGraphPositions(model) {
  const existing = model.graph?.nodes || {};
  const allVars = VARIABLE_LIST_KEYS.flatMap(key => model[key] || []);
  const missing = allVars.filter(v => !existing[v.id]);
  if (missing.length === 0) return model;

  const nodes = allVars.map(v => ({ id: v.id }));
  const edges = [];
  for (const f of model.flows || []) {
    if (f.sourceStockId) edges.push({ source: f.sourceStockId, target: f.id, weight: 3 });
    if (f.destStockId)   edges.push({ source: f.id, target: f.destStockId, weight: 3 });
  }
  for (const l of model.causalLinks || []) edges.push({ source: l.fromId, target: l.toId, weight: 1 });

  const positions = computeAutoLayout(nodes, edges);
  const filled = { ...existing };
  for (const v of missing) if (positions[v.id]) filled[v.id] = positions[v.id];
  return { ...model, graph: { ...(model.graph || {}), nodes: filled } };
}
