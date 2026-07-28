// Pure geometry for the drag-time alignment/snap guides — compares the
// dragged node's edges/center against every other node's edges/center on
// each axis independently, snaps to the closest match within a
// zoom-adjusted flow-space threshold, and returns guide lines to render.
// No React/DOM dependency, same as edgeGeometry.js/autoLayout.js.
import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';

const SNAP_PX = 5;
const GUIDE_OVERHANG = 40;

function nodeBounds(node) {
  const def = NODE_SHAPES[node.type] || DEFAULT_SHAPE;
  const width = node.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width);
  const height = node.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height);
  return {
    left: node.position.x, top: node.position.y,
    right: node.position.x + width, bottom: node.position.y + height,
  };
}

// draggedNode/otherNodes: React Flow node objects ({ id, type, position,
// measured? }). zoom: current viewport zoom (guides snap at a constant
// on-screen pixel distance, so the flow-space threshold shrinks as you
// zoom in). Returns { snappedPosition, guides }: snappedPosition always
// has x/y (equal to draggedNode.position when nothing is within range);
// guides is the (possibly empty) list of lines to draw.
export function computeAlignmentGuides(draggedNode, otherNodes, zoom = 1) {
  const threshold = SNAP_PX / (zoom || 1);
  const db = nodeBounds(draggedNode);

  const dCandX = [db.left, (db.left + db.right) / 2, db.right];
  const dCandY = [db.top, (db.top + db.bottom) / 2, db.bottom];

  let bestX = null;
  let bestY = null;

  for (const other of otherNodes) {
    const ob = nodeBounds(other);
    const oCandX = [ob.left, (ob.left + ob.right) / 2, ob.right];
    const oCandY = [ob.top, (ob.top + ob.bottom) / 2, ob.bottom];

    for (const dv of dCandX) {
      for (const ov of oCandX) {
        const delta = dv - ov;
        if (Math.abs(delta) < threshold && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
          bestX = { delta, guideAt: ov, other: ob };
        }
      }
    }
    for (const dv of dCandY) {
      for (const ov of oCandY) {
        const delta = dv - ov;
        if (Math.abs(delta) < threshold && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
          bestY = { delta, guideAt: ov, other: ob };
        }
      }
    }
  }

  const snappedPosition = {
    x: bestX ? draggedNode.position.x - bestX.delta : draggedNode.position.x,
    y: bestY ? draggedNode.position.y - bestY.delta : draggedNode.position.y,
  };

  const guides = [];
  if (bestX) {
    const from = Math.min(db.top, bestX.other.top) - GUIDE_OVERHANG;
    const to = Math.max(db.bottom, bestX.other.bottom) + GUIDE_OVERHANG;
    guides.push({ orientation: 'vertical', position: bestX.guideAt, from, to });
  }
  if (bestY) {
    const from = Math.min(db.left, bestY.other.left) - GUIDE_OVERHANG;
    const to = Math.max(db.right, bestY.other.right) + GUIDE_OVERHANG;
    guides.push({ orientation: 'horizontal', position: bestY.guideAt, from, to });
  }

  return { snappedPosition, guides };
}
