import { nodeDim } from './autoLayout.js';
import { NODE_SHAPES, autoPosition, estimatedNodeSizes } from './nodeShapes.js';
import { classifySatelliteConstants, applySatelliteDocking, visualHostId, SATELLITE_CHIP_WIDTH, SATELLITE_CHIP_HEIGHT } from './satellites.js';
import { buildGhostNodes, isGhostNodeId } from './ghosts.js';
import { buildCrossLaneWeights, computeLaneOrder, computeStructureLaneLayout } from './laneLayout.js';
import { containerRects, fixedSubModels, resolveContainerCollisions, refitSubModelContainers, SUBMODEL_CLEARANCE } from './subModelCollisions.js';

const KINDS = { stocks: 'stock', flows: 'flow', auxiliaries: 'auxiliary', constants: 'constant', tableFunctions: 'tableFunction' };
export const DEFAULT_INITIAL_ASPECT_RATIO = 1.5;

function bounds(rects) {
  if (!rects.length) return null;
  const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y));
  return { x, y, width: Math.max(...rects.map(r => r.x + r.width)) - x,
    height: Math.max(...rects.map(r => r.y + r.height)) - y };
}

function nodeRect(n) {
  if (!Number.isFinite(n.position?.x) || !Number.isFinite(n.position?.y)) return null;
  const size = n.data?.docked ? { width: SATELLITE_CHIP_WIDTH, height: SATELLITE_CHIP_HEIGHT } : n.measured;
  return { id: n.id, x: n.position.x, y: n.position.y, ...nodeDim(n.type, size) };
}

// Before DOM measurements exist, reserve wrapped label lines, not a proxy
// based on how many variables the container owns. Observed dimensions win.
function collapsedSize(sm, measured) {
  if (measured?.width && measured?.height) return measured;
  const shape = NODE_SHAPES.subModelCollapsed;
  const labelWidth = shape.width - 40; // existing collapsed box padding/borders
  let lines = 1, used = 0;
  for (const word of (sm.name || 'Sub-model').split(/\s+/)) {
    const width = [...word].reduce((sum, c) => sum + (c.charCodeAt(0) > 255 || /[mMwW]/.test(c) ? 13 : 8.5), 0);
    if (used && used + 8.5 + width > labelWidth) { lines++; used = 0; }
    if (width > labelWidth) { lines += Math.ceil(width / labelWidth) - 1; used = width % labelWidth || labelWidth; }
    else used += (used ? 8.5 : 0) + width;
  }
  return { width: shape.width, height: shape.height + (lines - 1) * 17 + (sm.headlineVariableId ? 14 : 0) };
}

// This is the same member-bound geometry and docking used by the canvas.
// Ghosts are never container bounds, but remain available as fixed obstacles.
export function initialSubModelGeometry(model, { measuredSizeByNodeId, visibleTypes = null, hiddenElementIds = new Set() } = {}) {
  // Before anything draws, a stock with units is boxed at its taller height.
  measuredSizeByNodeId = estimatedNodeSizes(model, measuredSizeByNodeId);
  const collapsedSubModelIds = new Set((model.subModels || []).filter(sm => model.graph?.subModelLayout?.[sm.id]?.collapsed).map(sm => sm.id));
  const nodes = Object.entries(KINDS).flatMap(([key, type]) => (model[key] || []).map((v, i) => ({
    id: v.id, type, data: v, position: model.graph?.nodes?.[v.id] || autoPosition(type, i), measured: measuredSizeByNodeId?.get(v.id),
    ...(collapsedSubModelIds.has(v.subModelId) ? { hidden: true } : {}),
  })));
  const drawn = applySatelliteDocking(nodes, classifySatelliteConstants(model), { visibleTypes, hiddenElementIds });
  const owners = new Set(nodes.map(n => n.data.subModelId));
  const containers = (model.subModels || []).filter(sm => owners.has(sm.id)).map(sm => {
    const collapsed = collapsedSubModelIds.has(sm.id);
    return { id: `subModel:${sm.id}`, type: 'subModel', position: nodes.find(n => n.data.subModelId === sm.id).position,
      data: { ...sm, collapsed }, ...(collapsed ? { measured: collapsedSize(sm, measuredSizeByNodeId?.get(`subModel:${sm.id}`)) } : {}) };
  });
  const fitted = refitSubModelContainers([...containers, ...drawn], { boundingKinds: visibleTypes, anchorKinds: null, hiddenElementIds });
  return { nodes: [...drawn, ...buildGhostNodes(model, { collapsedSubModelIds })], rects: containerRects(fitted) };
}

function shelf(rects, columns, origin) {
  const placed = [];
  let y = origin.y;
  for (let i = 0; i < rects.length; i += columns) {
    const row = rects.slice(i, i + columns);
    if (Math.floor(i / columns) % 2) row.reverse(); // connected order snakes between rows
    let x = origin.x;
    for (const r of row) { placed.push({ ...r, x, y }); x += r.width + SUBMODEL_CLEARANCE; }
    y += Math.max(...row.map(r => r.height)) + SUBMODEL_CLEARANCE;
  }
  return placed;
}

function score(rects, aspect, relationships) {
  const b = bounds(rects);
  if (!b) return 0;
  const area = Math.max(1, b.width * b.height);
  const used = rects.reduce((sum, r) => sum + r.width * r.height, 0);
  const byId = new Map(rects.map(r => [r.id, r]));
  let distance = 0, weight = 0;
  for (const [a, c, w] of relationships) {
    const x = byId.get(a), y = byId.get(c);
    if (!x || !y) continue;
    distance += w * (Math.abs(x.x + x.width / 2 - y.x - y.width / 2) + Math.abs(x.y + x.height / 2 - y.y - y.height / 2));
    weight += w;
  }
  return Math.abs(Math.log((b.width / b.height) / aspect))
    + 0.15 * Math.log(Math.max(1, area / Math.max(1, used)))
    + (weight ? 0.05 * distance / weight / Math.sqrt(area) : 0);
}

// Shared stage AFTER the existing lane internals: new layouts and explicit
// whole-diagram Tidy/Reset only. Packing changes whole-group offsets.
export function balanceInitialSubModels(model, { canvasAspectRatio = DEFAULT_INITIAL_ASPECT_RATIO, measuredSizeByNodeId, visibleTypes = null, hiddenElementIds = new Set(), previousPositions = null } = {}) {
  const original = model.graph?.nodes || {};
  const { nodes, rects } = initialSubModelGeometry(model, { measuredSizeByNodeId, visibleTypes, hiddenElementIds });
  // Explicit Tidy regenerates lane internals before packing. Keep its previous
  // visible anchor (mixed folds have different padding), and translate saved
  // satellite anchors into the regenerated lane BEFORE applying the pack delta.
  // Otherwise each Tidy adds that delta again to anchors the lane engine omits.
  const priorBounds = previousPositions && bounds(initialSubModelGeometry({ ...model,
    graph: { ...model.graph, nodes: previousPositions } }, { measuredSizeByNodeId, visibleTypes, hiddenElementIds }).rects);
  const priorPrimaries = new Map(), currentPrimaries = new Map();
  if (previousPositions) for (const n of nodes) {
    if (isGhostNodeId(n.id) || n.data?.docked || !previousPositions[n.id]) continue;
    if (![previousPositions[n.id].x, previousPositions[n.id].y, n.position.x, n.position.y].every(Number.isFinite)) continue;
    for (const [map, p] of [[priorPrimaries, previousPositions[n.id]], [currentPrimaries, n.position]]) {
      const owner = n.data?.subModelId;
      const old = map.get(owner);
      map.set(owner, old ? { x: Math.min(old.x, p.x), y: Math.min(old.y, p.y) } : p);
    }
  }
  // Satellite rows are excluded by the internal SD layout. Persist their
  // primary anchors now, rather than letting a later open backfill them with
  // unrelated dagre coordinates and change collapsed geometry.
  let completed = original;
  for (const n of nodes) {
    if (isGhostNodeId(n.id) || original[n.id]) continue;
    const p = n.data?.undockedPosition || n.position;
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
    if (completed === original) completed = { ...original };
    completed[n.id] = { x: p.x, y: p.y };
  }
  if (rects.length < 2) return completed;
  const aspect = Number.isFinite(canvasAspectRatio) && canvasAspectRatio > 0 ? Math.min(4, Math.max(0.4, canvasAspectRatio)) : DEFAULT_INITIAL_ASPECT_RATIO;
  const pins = new Set(model.graph?.pinnedIds || []);
  const fixed = fixedSubModels(nodes, pins, pins, { boundingKinds: visibleTypes, hiddenElementIds });
  const fixedRects = rects.filter(r => fixed.has(r.id));
  const movable = new Map(rects.filter(r => !fixed.has(r.id)).map(r => [r.id, r]));
  const registered = new Set(rects.map(r => r.id));
  const laneOf = new Map(nodes.filter(n => !isGhostNodeId(n.id)).map(n => [n.id, registered.has(n.data.subModelId) ? n.data.subModelId : null]));
  const weights = buildCrossLaneWeights(model, laneOf);
  const order = computeLaneOrder([...movable.keys()], weights);
  const relationships = [];
  const ids = rects.map(r => r.id);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const w = weights.get([ids[i], ids[j]].sort().join('|')) || 0;
    if (w) relationships.push([ids[i], ids[j], w]);
  }
  // User ghosts keep their exact positions, even when unpinned. Primaries
  // without a registered owner get their own region, never a fake sub-model.
  const byId = new Map(nodes.map(n => [n.id, n]));
  // Only an actual satellite pin constrains an unassigned consumer. Ordinary
  // cross-owned rows belong to that consumer's region, not their logical box.
  const coupled = new Set(nodes.filter(n => n.data.docked && pins.has(n.id)
    && !registered.has(visualHostId(n, byId))).map(n => n.data.dockedConsumerId));
  const visibleKinds = visibleTypes && new Set(visibleTypes);
  const obstacles = nodes.filter(n => !n.hidden && !(registered.has(n.data.subModelId) && model.graph?.subModelLayout?.[n.data.subModelId]?.collapsed)
    && (isGhostNodeId(n.id) || pins.has(n.id) || coupled.has(n.id)
      || (n.data.docked && !registered.has(visualHostId(n, byId))
        && (pins.has(n.data.dockedConsumerId) || coupled.has(n.data.dockedConsumerId))
        && (!visibleKinds || visibleKinds.has(n.type)) && !hiddenElementIds.has(n.id)))).map(nodeRect).filter(Boolean);
  const unassigned = nodes.filter(n => !isGhostNodeId(n.id) && !registered.has(n.data.subModelId) && !pins.has(n.id) && !coupled.has(n.id) && !n.data.docked);
  const freeIds = new Set(unassigned.map(n => n.id));
  const freeBox = bounds(nodes.filter(n => freeIds.has(n.id) || (n.data.docked && !n.hidden
    && !registered.has(visualHostId(n, byId)) && freeIds.has(n.data.dockedConsumerId)
    && (!visibleKinds || visibleKinds.has(n.type)) && !hiddenElementIds.has(n.id))).map(nodeRect).filter(Boolean));
  const anchors = [...fixedRects, ...obstacles];
  const anchorBounds = bounds(anchors) || priorBounds || bounds(rects);
  const origin = { x: anchorBounds?.x ?? 0, y: anchorBounds?.y ?? 0 };
  const candidates = [];
  for (let columns = 1; columns <= Math.max(1, order.length); columns++) {
    const placed = [...fixedRects, ...shelf(order.map(id => movable.get(id)), columns, origin)];
    const b = bounds(placed);
    const regions = freeBox && b ? [
      { ...freeBox, id: null, x: b.x, y: b.y + b.height + SUBMODEL_CLEARANCE },
      { ...freeBox, id: null, x: b.x + b.width + SUBMODEL_CLEARANCE, y: b.y },
    ] : [null];
    for (const region of regions) {
      const boxes = region ? [...placed, region] : placed;
      candidates.push({ boxes, score: score(boxes, aspect, relationships) });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  let best = null;
  // Compare a few good shelf shapes after the SAME Batch 12 obstacle repair.
  for (const candidate of candidates.slice(0, 3)) {
    const { moves } = resolveContainerCollisions(candidate.boxes, candidate.boxes.map(r => r.id), fixed, { obstacles });
    const boxes = candidate.boxes.map(r => { const d = moves.get(r.id); return d ? { ...r, x: r.x + d.dx, y: r.y + d.dy } : r; });
    const value = score([...boxes, ...obstacles], aspect, relationships);
    if (!best || value < best.score) best = { boxes, score: value };
  }
  if (!best) return completed;
  const source = new Map(rects.map(r => [r.id, r]));
  if (freeBox) source.set(null, freeBox);
  const destination = new Map(best.boxes.map(r => [r.id, r]));
  const result = { ...completed };
  for (const n of nodes) {
    if (isGhostNodeId(n.id) || pins.has(n.id) || coupled.has(n.id) || !completed[n.id]) continue;
    const owner = registered.has(n.data.subModelId) ? n.data.subModelId : null;
    if (fixed.has(owner) || (owner === null && n.data.docked)) continue;
    const a = source.get(owner), b = destination.get(owner);
    const oldPrimary = n.data?.docked && priorPrimaries.get(n.data.subModelId);
    const newPrimary = n.data?.docked && currentPrimaries.get(n.data.subModelId);
    const dx = oldPrimary && newPrimary ? newPrimary.x - oldPrimary.x : 0;
    const dy = oldPrimary && newPrimary ? newPrimary.y - oldPrimary.y : 0;
    if (a && b) result[n.id] = { x: completed[n.id].x + dx + b.x - a.x, y: completed[n.id].y + dy + b.y - a.y };
  }
  return result;
}

// View adapter only: use the SAME rectangle packer, with the structure map,
// its own pins and only the topology/objects this diagram actually displays.
// The derived model is never persisted; the result contains stock/flow IDs only.
export function balanceStructureSubModels(model, positions = model.graph?.structureNodes || {}, options = {}) {
  const variables = [...(model.stocks || []), ...(model.flows || [])];
  const ids = new Set(variables.map(v => v.id));
  const nodes = Object.fromEntries(variables.flatMap(v => {
    const p = positions[v.id] || model.graph?.nodes?.[v.id];
    return p ? [[v.id, p]] : [];
  }));
  const structure = {
    ...model, auxiliaries: [], constants: [], tableFunctions: [],
    causalLinks: (model.causalLinks || []).filter(l => ids.has(l.fromId) && ids.has(l.toId)),
    graph: { ...model.graph, nodes, ghosts: [],
      ...(options.flattenSubModels ? { subModelLayout: Object.fromEntries((model.subModels || []).map(sm => [sm.id, { collapsed: false }])) } : {}),
      pinnedIds: [...(options.pinnedIds || model.graph?.structurePinnedIds || [])] },
  };
  return balanceInitialSubModels(structure, options);
}

// Existing lane internals first; pack only whole-diagram operations. Scoped
// and hidden-lane Tidy keep their established in-place behaviour.
export function computeBalancedStructureLayout(model, options = {}) {
  const existingPositions = options.existingPositions || { ...model.graph?.nodes, ...model.graph?.structureNodes };
  const pinnedIds = options.pinnedIds || new Set(model.graph?.structurePinnedIds || []);
  const positions = computeStructureLaneLayout(model, { ...options, existingPositions, pinnedIds });
  if (options.onlySubModelId !== undefined || options.hiddenSubModelIds?.size) return positions;
  return balanceStructureSubModels(model, { ...existingPositions, ...positions }, { ...options, pinnedIds, previousPositions: existingPositions });
}
