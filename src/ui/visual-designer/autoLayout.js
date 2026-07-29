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
