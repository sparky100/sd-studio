import { NODE_SHAPES, SUBMODEL_PADDING, SUBMODEL_HEADER_HEIGHT } from './nodeShapes.js';
import { nearestClearBox } from './fixedObstacles.js';
import { isGhostNodeId } from './ghosts.js';

export const SUBMODEL_CLEARANCE = SUBMODEL_PADDING * 2;
const MEMBER_KINDS = new Set(['stock', 'flow', 'auxiliary', 'constant', 'tableFunction']);

// Shared by rendering, initial placement and fold reflow.
export function subModelContainerGeometry({ left, top, right, bottom }, collapsed) {
  return collapsed
    ? { position: { x: left, y: top - SUBMODEL_HEADER_HEIGHT }, style: undefined }
    : { position: { x: left - SUBMODEL_PADDING, y: top - SUBMODEL_PADDING - SUBMODEL_HEADER_HEIGHT },
      style: { width: right - left + SUBMODEL_PADDING * 2, height: bottom - top + SUBMODEL_PADDING * 2 + SUBMODEL_HEADER_HEIGHT } };
}

export function containerRects(nodes) {
  return nodes.filter(n => n.type === 'subModel' && !n.hidden).map(n => {
    const collapsed = n.data.collapsed;
    return { id: n.data.id, name: n.data.name, x: n.position.x, y: n.position.y,
      width: collapsed ? (n.measured?.width || NODE_SHAPES.subModelCollapsed.width) : (n.style?.width || NODE_SHAPES.subModel.width),
      height: collapsed ? (n.measured?.height || NODE_SHAPES.subModelCollapsed.height) : (n.style?.height || NODE_SHAPES.subModel.height) };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

export function containerOverlap(a, b, gap = SUBMODEL_CLEARANCE) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x
    && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

export function containerConflicts(rects, gap = 0) {
  const result = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    if (containerOverlap(rects[i], rects[j], gap)) result.push([rects[i], rects[j]]);
  }
  return result;
}

export function fixedSubModels(nodes, pins, ghostPins = pins, { structureView = false } = {}) {
  const fixed = new Set();
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const n of nodes) {
    if (!MEMBER_KINDS.has(n.type) || (structureView && !['stock', 'flow'].includes(n.type))) continue;
    if (!n.data?.subModelId) continue;
    if ((isGhostNodeId(n.id) ? ghostPins : pins).has(n.id)) fixed.add(n.data.subModelId);
    // A chip owned by one group but docked in another prevents either group
    // moving rigidly on its own. Do not change docking or ownership here.
    if (n.data.docked) {
      const other = byId.get(n.data.dockedConsumerId)?.data?.subModelId;
      if (other !== n.data.subModelId) {
        fixed.add(n.data.subModelId);
        if (other) fixed.add(other);
      }
    }
  }
  return fixed;
}

// Event-driven, bounded repair: a moved box is clear of EVERY other box,
// so it creates no new collisions and never needs to move again. Only
// collision participants move. Distant groups with no overlap stay put.
export function resolveContainerCollisions(rects, changedIds, fixedIds, { obstacles = [] } = {}) {
  const boxes = rects.map(r => ({ ...r }));
  const active = new Set(changedIds);
  const changed = new Set(changedIds);
  const moves = new Map();
  for (let step = 0; step < boxes.length; step++) {
    let moving = null;
    for (let i = 0; i < boxes.length && !moving; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      // Existing unrelated overlaps also need repair, but do not move distant
      // groups merely to increase a non-overlapping gap or reclaim whitespace.
      const gap = active.has(a.id) || active.has(b.id) ? SUBMODEL_CLEARANCE : 0;
      if (!containerOverlap(a, b, gap)) continue;
      if (fixedIds.has(a.id) && fixedIds.has(b.id)) continue;
      moving = fixedIds.has(a.id) ? b : fixedIds.has(b.id) ? a
        : changed.has(b.id) && !changed.has(a.id) ? a : b;
      active.add(a.id); active.add(b.id);
      break;
    }
    if (!moving) moving = boxes.find(b => !fixedIds.has(b.id) && obstacles.some(o => containerOverlap(b, o)));
    if (!moving) break;
    const next = nearestClearBox(moving, [...boxes.filter(b => b.id !== moving.id), ...obstacles], SUBMODEL_CLEARANCE);
    moves.set(moving.id, { dx: next.x - moving.x, dy: next.y - moving.y });
    Object.assign(moving, next);
  }
  return { moves, conflicts: containerConflicts(boxes, SUBMODEL_CLEARANCE) };
}
