import { NODE_SHAPES, SUBMODEL_PADDING, SUBMODEL_HEADER_HEIGHT } from './nodeShapes.js';
import { nearestClearBox } from './fixedObstacles.js';
import { isGhostNodeId } from './ghosts.js';
import { DEFAULT_SHAPE } from './nodeShapes.js';
import { SATELLITE_CHIP_WIDTH, SATELLITE_CHIP_HEIGHT } from './satellites.js';

export const SUBMODEL_CLEARANCE = SUBMODEL_PADDING * 2;
const MEMBER_KINDS = new Set(['stock', 'flow', 'auxiliary', 'constant', 'tableFunction']);

// Shared by rendering, initial placement and fold reflow.
export function subModelContainerGeometry({ left, top, right, bottom }, collapsed) {
  return collapsed
    ? { position: { x: left, y: top - SUBMODEL_HEADER_HEIGHT }, style: undefined }
    : { position: { x: left - SUBMODEL_PADDING, y: top - SUBMODEL_PADDING - SUBMODEL_HEADER_HEIGHT },
      style: { width: right - left + SUBMODEL_PADDING * 2, height: bottom - top + SUBMODEL_PADDING * 2 + SUBMODEL_HEADER_HEIGHT } };
}

function memberBounds(nodes, undocked = false) {
  if (!nodes.length) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const n of nodes) {
    const p = undocked ? (n.data?.undockedPosition || n.position) : n.position;
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
    const shape = NODE_SHAPES[n.type] || DEFAULT_SHAPE;
    // Chips have a fixed CSS footprint; a stale full-constant measurement
    // must not enlarge the container while the mode changes.
    const width = n.data?.docked && !undocked ? SATELLITE_CHIP_WIDTH
      : n.measured?.width ?? (shape.shape === 'circle' ? shape.diameter : shape.width);
    const height = n.data?.docked && !undocked ? SATELLITE_CHIP_HEIGHT
      : n.measured?.height ?? (shape.shape === 'circle' ? shape.diameter : shape.height);
    left = Math.min(left, p.x); top = Math.min(top, p.y);
    right = Math.max(right, p.x + width); bottom = Math.max(bottom, p.y + height);
  }
  return left === Infinity ? null : { left, top, right, bottom };
}

// One fit implementation for initial planning, fold previews and rendering.
// Expanded boxes enclose only displayed contents. Collapsed anchors remain
// independent of invisible docked chips and Full-diagram kind filters.
export function refitSubModelContainers(liveNodes, { boundingKinds = null, anchorKinds = boundingKinds, hiddenElementIds = new Set() } = {}) {
  const visibleKinds = boundingKinds && new Set(boundingKinds);
  const anchoredKinds = anchorKinds && new Set(anchorKinds);
  const members = new Map();
  for (const n of liveNodes) {
    if (!MEMBER_KINDS.has(n.type) || isGhostNodeId(n.id) || !n.data?.subModelId) continue;
    if (!members.has(n.data.subModelId)) members.set(n.data.subModelId, []);
    members.get(n.data.subModelId).push(n);
  }
  let changed = false;
  const result = liveNodes.map(n => {
    if (n.type !== 'subModel') return n;
    const all = members.get(n.data.id) || [];
    const anchors = all.filter(m => !anchoredKinds || anchoredKinds.has(m.type));
    const primaries = anchors.filter(m => !m.data?.docked);
    const anchor = memberBounds(primaries.length ? primaries : anchors, !primaries.length);
    if (!anchor) return n;
    const visible = all.filter(m => !m.hidden && (!visibleKinds || visibleKinds.has(m.type)) && !hiddenElementIds.has(m.id));
    let bounds = n.data.collapsed ? anchor : memberBounds(visible);
    if (!bounds) bounds = { ...anchor, right: anchor.left + NODE_SHAPES.subModelCollapsed.width - SUBMODEL_PADDING * 2, bottom: anchor.top };
    const { position, style } = subModelContainerGeometry(bounds, !!n.data.collapsed);
    const sameSize = (!style && !n.style) || (style?.width === n.style?.width && style?.height === n.style?.height);
    if (position.x === n.position.x && position.y === n.position.y && sameSize) return n;
    changed = true;
    return { ...n, position, style };
  });
  return changed ? result : liveNodes;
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

export function fixedSubModels(nodes, pins, ghostPins = pins, { structureView = false, boundingKinds = null, hiddenElementIds = new Set() } = {}) {
  const fixed = new Set();
  const visibleKinds = boundingKinds && new Set(boundingKinds);
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const n of nodes) {
    if (!MEMBER_KINDS.has(n.type) || (structureView && !['stock', 'flow'].includes(n.type))) continue;
    if (!n.data?.subModelId) continue;
    if ((isGhostNodeId(n.id) ? ghostPins : pins).has(n.id)) fixed.add(n.data.subModelId);
    // A chip owned by one group but docked in another prevents either group
    // moving rigidly on its own. Do not change docking or ownership here.
    if (n.data.docked && !n.hidden && (!visibleKinds || visibleKinds.has(n.type)) && !hiddenElementIds.has(n.id)) {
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
