// 2G2 (ADR-031/UX-02): cloud sources/sinks for boundary flows — a flow
// whose sourceStockId or destStockId is null (material entering/leaving
// the model). A pure, render-time overlay: for each boundary flow this
// derives a synthetic cloud node plus a pipe edge connecting it to that
// flow, computed fresh from the flow's CURRENT on-screen position every
// call — never fed into dagre, never persisted to model.graph. Kept out
// of VisualDesigner.jsx (same reasoning as ghosts.js/dropConnect.js/
// satellites.js) so this can be unit-tested directly without rendering
// the canvas.
//
// This deliberately does NOT go through satellites.js — that system docks
// satellite *constants*, a real model.constants row with its own
// identity referenced by exactly one equation. A cloud has no
// model-variable identity at all, so it doesn't fit that mechanism. The
// correct precedent is VisualDesigner.jsx's buildSubModelContainers/
// fittedNodes: a bounding box computed live, purely as a function of its
// members' already-resolved positions.

import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';

export const CLOUD_SRC_PREFIX = 'cloud-src-';
export const CLOUD_DST_PREFIX = 'cloud-dst-';

const FIELD_PREFIX = { sourceStockId: CLOUD_SRC_PREFIX, destStockId: CLOUD_DST_PREFIX };

export function cloudNodeId(flowId, field) {
  return FIELD_PREFIX[field] + flowId;
}

// Returns { flowId, field } for a cloud node id, or null for anything
// else — the one place the cloud-id naming convention is decoded, so
// callers (VisualDesigner's onNodeClick/onConnect) never have to know the
// prefix scheme directly.
export function parseCloudNodeId(id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith(CLOUD_SRC_PREFIX)) return { flowId: id.slice(CLOUD_SRC_PREFIX.length), field: 'sourceStockId' };
  if (id.startsWith(CLOUD_DST_PREFIX)) return { flowId: id.slice(CLOUD_DST_PREFIX.length), field: 'destStockId' };
  return null;
}

const CLOUD_DIAMETER = NODE_SHAPES.cloud.diameter;
// Distance from the flow's own center to its cloud's center, along the
// pipe axis — not laid out, just a fixed offset from something that
// already has been (see this file's own header comment).
const CLOUD_OFFSET = 90;

// Generic width/height read (same pattern as PipeFlowEdge.jsx's toNode())
// — never assumes a specific kind's shape, per ADR-031's layout-safety
// analysis. Live measured.width/height wins once React Flow has painted
// the node; the NODE_SHAPES fallback covers the frame before that.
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

// +1 = cloud sits to the right of the flow, -1 = to the left. When the
// flow's OTHER end is already connected to a real stock, the cloud
// continues that same pipe axis (away from the connected stock) so
// stock->flow->cloud reads as one continuous line rather than picking an
// arbitrary side; with neither end connected (both are boundary flows,
// e.g. a freshly-created disconnected flow), there's no axis to read yet,
// so source defaults left and dest defaults right.
function axisDirection(field, flowCenter, connectedNode) {
  if (!connectedNode) return field === 'sourceStockId' ? -1 : 1;
  const connectedCenter = nodeCenter(connectedNode);
  return connectedCenter.x >= flowCenter.x ? -1 : 1;
}

// Builds { nodes, edges } for every boundary flow among `liveNodes` (the
// CURRENT, already-positioned node list — VisualDesigner's fittedNodes,
// not model.graph, so a cloud tracks its flow through drags and
// re-layouts with no stored position of its own). `flows` is model.flows.
export function buildCloudOverlay(flows, liveNodes) {
  // Hidden nodes (members of a hidden or collapsed sub-model) count as off
  // screen: their flows' clouds used to be drawn anyway, floating alone.
  const nodeById = new Map((liveNodes || []).filter(n => !n.hidden).map(n => [n.id, n]));
  const nodes = [];
  const edges = [];

  for (const f of flows || []) {
    const flowNode = nodeById.get(f.id);
    if (!flowNode) continue; // not on screen this frame (e.g. hidden/collapsed)
    const flowCenter = nodeCenter(flowNode);

    for (const field of ['sourceStockId', 'destStockId']) {
      if (f[field]) continue; // connected on this end — no cloud needed
      const connectedNode = field === 'sourceStockId'
        ? (f.destStockId ? nodeById.get(f.destStockId) : null)
        : (f.sourceStockId ? nodeById.get(f.sourceStockId) : null);
      const dir = axisDirection(field, flowCenter, connectedNode);
      const cx = flowCenter.x + dir * CLOUD_OFFSET;
      const cy = flowCenter.y;
      const id = cloudNodeId(f.id, field);
      nodes.push({
        id, type: 'cloud',
        position: { x: cx - CLOUD_DIAMETER / 2, y: cy - CLOUD_DIAMETER / 2 },
        // Never draggable (position follows its flow, recomputed every
        // render) and never marquee-selectable (it isn't a real model
        // variable — click-to-select is handled separately, redirecting
        // to the underlying flow). focusable: false keeps it out of
        // React Flow's own Tab-order too, for the same reason.
        draggable: false, selectable: false, focusable: false,
        data: { flowId: f.id, field },
      });
      // field === 'sourceStockId' means the cloud IS the source (material
      // flows cloud -> flow); 'destStockId' means the flow feeds OUT to
      // the cloud (flow -> cloud).
      edges.push(field === 'sourceStockId'
        ? { id: `e-${id}-${f.id}`, source: id, target: f.id, sourceHandle: 'right', targetHandle: 'left', type: 'pipeFlow' }
        : { id: `e-${f.id}-${id}`, source: f.id, target: id, sourceHandle: 'right', targetHandle: 'left', type: 'pipeFlow' });
    }
  }

  return { nodes, edges };
}
