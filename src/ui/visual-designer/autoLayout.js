// Wraps dagre to compute an automatic layout for the canvas graph.
// Purely cosmetic — writes back into model.graph.nodes, the same field
// manual dragging already updates (onNodeDragStop in VisualDesigner.jsx).
// See docs/decisions/ADR-008-auto-layout-and-annotations.md. relayoutKinds
// below is the one exception: it never touches model.graph.nodes at all —
// see its own comment.

import dagre from 'dagre';
import { NODE_SHAPES, DEFAULT_SHAPE, estimatedNodeSizes } from './nodeShapes.js';
import { isGhostNodeId } from './ghosts.js';

// Per-kind layout dimensions — circles route their diameter, rects their
// width/height. Nodes without a `kind` fall back to DEFAULT_SHAPE (the
// 140x60 stock box), so every pre-existing caller/test that passes bare
// {id} nodes keeps laying out exactly as before.
//
// sizeOverride ({width,height}, optional): a live-measured size that wins
// over the fixed per-kind table when the caller actually has one -- e.g.
// VisualDesigner.jsx's handleAutoLayout, which runs against already-
// rendered React Flow nodes with `.measured` populated once a node has
// grown taller than its kind's default to fit a long wrapped name.
// Without this, dagre would space that node from its neighbors assuming
// the old small default size, and the taller node could then visually
// overlap whatever's next to it once actually rendered. Falls back to the
// existing fixed-per-kind lookup exactly as before when omitted -- every
// pre-existing caller (backfillGraphPositions, relayoutKinds,
// seedStructureLayout, and every existing test) passes no override and
// keeps today's behavior bit-for-bit.
export function nodeDim(kind, sizeOverride) {
  if (sizeOverride?.width && sizeOverride?.height) return { width: sizeOverride.width, height: sizeOverride.height };
  const def = NODE_SHAPES[kind] || DEFAULT_SHAPE;
  return def.shape === 'circle'
    ? { width: def.diameter, height: def.diameter }
    : { width: def.width, height: def.height };
}

// nodes: [{id, kind?, size?}], edges: [{source, target, weight?}] — same
// shape buildGraphFromModel produces, plus an optional per-edge `weight`
// (defaults to 1, dagre's own default) that VisualDesigner.jsx uses to
// keep the stock-flow backbone dominant even once causal links are
// included in the graph — see VisualDesigner.jsx's handleAutoLayout.
// `size` (optional {width,height} per node) overrides the fixed per-kind
// table -- see nodeDim's own comment. Returns { [id]: {x, y} }. Never
// throws on an empty, disconnected, or cyclic graph — dagre lays out
// disconnected components independently, and always breaks cycles
// internally before ranking (acyclic.run/undo in dagre's own layout
// pipeline), regardless of the acyclicer option below.
//
// Each node is laid out at its own rendered size (via nodeDim) and its
// returned top-left corner is derived from that same size. Using one
// uniform box for every node (as this used to) makes dagre center every
// node on the same grid, but a non-stock-sized node then renders offset
// from that center — e.g. a flow (84x84) sat 28px left and 12px below the
// stock-flow backbone's center line after flows were enlarged from 64px.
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

  const dims = {};
  for (const n of nodes) {
    dims[n.id] = nodeDim(n.kind, n.size);
    g.setNode(n.id, dims[n.id]);
  }
  for (const e of edges) {
    if (g.hasNode(e.source) && g.hasNode(e.target)) g.setEdge(e.source, e.target, { weight: e.weight || 1 });
  }

  dagre.layout(g);

  const positions = {};
  for (const n of nodes) {
    const p = g.node(n.id);
    const { width, height } = dims[n.id];
    positions[n.id] = { x: Math.round(p.x - width / 2), y: Math.round(p.y - height / 2) };
  }
  return positions;
}

const VARIABLE_LIST_KEYS = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];
const KIND_FOR_KEY = { stocks: 'stock', flows: 'flow', auxiliaries: 'auxiliary', constants: 'constant', tableFunctions: 'tableFunction' };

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
  const allVars = VARIABLE_LIST_KEYS.flatMap(key => (model[key] || []).map(v => ({ id: v.id, kind: KIND_FOR_KEY[key] })));
  const missing = allVars.filter(v => !existing[v.id]);
  if (missing.length === 0) return model;

  const sizes = estimatedNodeSizes(model);
  const nodes = allVars.map(v => ({ id: v.id, kind: v.kind, size: sizes.get(v.id) }));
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

// Recomputes positions for just the nodes whose `type` is in `kinds`,
// leaving every other node (a different kind, an annotation, a ghost)
// exactly as it was — same object reference, so callers doing a shallow
// diff/memoization on individual nodes see no change for anything untouched.
// `edges` is returned unchanged.
//
// Unlike every other function in this file, this one takes/returns React
// Flow's own {nodes, edges} shape (buildGraphFromModel's output) instead of
// a model — and deliberately has no `model`/`onChange` parameter at all.
// That's not an oversight: it's what makes "this never writes into
// model.graph.nodes" a property of the function's signature, not just its
// current implementation. It exists for VisualDesigner.jsx's read-only
// Flow/Replay canvas: that view always shows just stocks+flows, but their
// stored positions (model.graph.nodes) may have been computed as part of a
// much bigger layout that also included auxiliaries/constants -- with those
// hidden, the stock/flow subset alone can look scattered, with gaps where
// the now-invisible nodes used to justify the spacing. Recomputing a
// layout scoped to only the visible kinds fixes that, purely for rendering
// -- the Design canvas's own saved positions are never touched.
//
// Ghost nodes are excluded from the layout input, same rationale as
// VisualDesigner.jsx's handleAutoLayout: they have no pipe edges of their
// own (extra placements of a variable, not physical connections), so
// dagre would place them arbitrarily.
export function relayoutKinds({ nodes, edges }, kinds) {
  const layoutNodes = nodes
    .filter(n => !isGhostNodeId(n.id) && kinds.includes(n.type))
    // size: threads a node's real measured size through when it's
    // available (see computeAutoLayout's own comment) -- a no-op today
    // for most callers, since the nodes passed in right after a fresh
    // buildGraphFromModel rebuild won't have `.measured` populated yet,
    // but harmless and correct if this is ever called with already-
    // mounted React Flow nodes that do.
    .map(n => ({ id: n.id, kind: n.type, size: n.measured ? { width: n.measured.width, height: n.measured.height } : undefined }));
  if (layoutNodes.length === 0) return { nodes, edges };

  const layoutEdges = edges.map(e => ({ source: e.source, target: e.target, weight: e.type === 'causalLink' ? 1 : 3 }));
  const positions = computeAutoLayout(layoutNodes, layoutEdges);
  return {
    nodes: nodes.map(n => (positions[n.id] ? { ...n, position: positions[n.id] } : n)),
    edges,
  };
}
