// Wraps dagre to compute an automatic layout for the canvas graph.
// Purely cosmetic — writes back into model.graph.nodes, the same field
// manual dragging already updates (onNodeDragStop in VisualDesigner.jsx).
// See docs/decisions/ADR-008-auto-layout-and-annotations.md.

import dagre from 'dagre';

const NODE_WIDTH = 140;
const NODE_HEIGHT = 60;

// nodes: [{id}], edges: [{source, target}] — same shape buildGraphFromModel
// produces. Returns { [id]: {x, y} }. Never throws on an empty or
// disconnected graph — dagre lays out disconnected components independently.
export function computeAutoLayout(nodes, edges, options = {}) {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: options.rankdir || 'LR', nodesep: 60, ranksep: 100 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const n of nodes) g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const e of edges) {
    if (g.hasNode(e.source) && g.hasNode(e.target)) g.setEdge(e.source, e.target);
  }

  dagre.layout(g);

  const positions = {};
  for (const n of nodes) {
    const p = g.node(n.id);
    positions[n.id] = { x: Math.round(p.x - NODE_WIDTH / 2), y: Math.round(p.y - NODE_HEIGHT / 2) };
  }
  return positions;
}
