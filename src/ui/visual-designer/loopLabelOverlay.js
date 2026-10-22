// 2G4 (ADR-031/UX-05): opt-in R/B loop-label chips — a pure, render-time
// overlay, same convention as cloudOverlay.js's own header comment
// (VisualDesigner.jsx's buildSubModelContainers/fittedNodes precedent: a
// position computed live, purely as a function of its members' already-
// resolved positions, never fed into dagre, never persisted to
// model.graph). Kept out of VisualDesigner.jsx so this can be unit-tested
// directly without rendering the canvas.

import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';

export const LOOP_LABEL_PREFIX = 'loop-label-';

export function loopLabelNodeId(stableId) {
  return LOOP_LABEL_PREFIX + stableId;
}

// id -> stableId, or null for anything else — mirrors cloudOverlay.js's
// parseCloudNodeId so VisualDesigner's onNodeClick decodes both the same
// way, without either module knowing about the other's id scheme.
export function parseLoopLabelNodeId(id) {
  if (typeof id !== 'string' || !id.startsWith(LOOP_LABEL_PREFIX)) return null;
  return id.slice(LOOP_LABEL_PREFIX.length);
}

// Generic width/height read (same pattern as cloudOverlay.js's nodeSize/
// PipeFlowEdge.jsx's toNode()) — never assumes a specific kind's shape.
function nodeSize(node) {
  const def = NODE_SHAPES[node.type] || DEFAULT_SHAPE;
  return {
    width: node.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width),
    height: node.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height),
  };
}

function nodeCenter(node) {
  const { width, height } = nodeSize(node);
  return { x: node.position.x + width / 2, y: node.position.y + height / 2 };
}

// The chip's own footprint, for placing its position (top-left, React
// Flow's convention) from a computed centroid center.
const LABEL_DIAMETER = 28;

function placeLoopType(list, type, nodeById, nodes) {
  list.forEach((loop, i) => {
    const centers = loop.nodeIds.map(id => nodeById.get(id)).filter(Boolean).map(nodeCenter);
    if (centers.length === 0) return; // none of this loop's members are on screen this frame (e.g. hidden/collapsed)
    const cx = centers.reduce((s, c) => s + c.x, 0) / centers.length;
    const cy = centers.reduce((s, c) => s + c.y, 0) / centers.length;
    nodes.push({
      id: loopLabelNodeId(loop.stableId),
      type: 'loopLabel',
      position: { x: cx - LABEL_DIAMETER / 2, y: cy - LABEL_DIAMETER / 2 },
      // Never draggable (position follows its loop's members, recomputed
      // every render) and never marquee-selectable (it isn't a real model
      // variable — click-to-select is handled separately in
      // VisualDesigner's onNodeClick, same treatment as a cloud node).
      draggable: false, selectable: false, focusable: false,
      data: { label: loop.label || `${type}${i + 1}`, type, stableId: loop.stableId },
    });
  });
}

// Builds one synthetic chip node per detected loop, placed at the
// centroid of its member nodes' CURRENT on-screen centers (liveNodes --
// VisualDesigner's fittedNodes, not model.graph, so a chip tracks its
// loop through drags and re-layouts with no stored position of its own).
// `loops` is detectLoops(model)'s own return shape ({ reinforcing,
// balancing }) -- numbering is per-type DETECTION order
// (loops.reinforcing[i] -> R{i+1}, loops.balancing[i] -> B{i+1}), stable
// for a given model build; the plan explicitly calls stable ids across
// edits out of scope for v1.
export function buildLoopLabelOverlay(loops, liveNodes) {
  // Hidden nodes (members of a hidden or collapsed sub-model) are off
  // screen, so they don't place a loop's chip.
  const nodeById = new Map((liveNodes || []).filter(n => !n.hidden).map(n => [n.id, n]));
  const nodes = [];
  placeLoopType(loops?.reinforcing || [], 'R', nodeById, nodes);
  placeLoopType(loops?.balancing || [], 'B', nodeById, nodes);
  return nodes;
}
