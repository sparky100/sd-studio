import { nodeDim } from './autoLayout.js';
import { chipRowExtent } from './satellites.js';
import { toGhostNodeId } from './ghosts.js';

// Same clearance as the canvas layout metrics. No container reflow here.
export const PIN_CLEARANCE = 24;
const LISTS = { stocks: 'stock', flows: 'flow', auxiliaries: 'auxiliary', constants: 'constant', tableFunctions: 'tableFunction', annotations: 'annotation' };

export function modelLayoutNodes(model, { existingPositions = model.graph?.nodes || {}, measuredSizeByNodeId, satelliteByConstantId = new Map() } = {}) {
  const chips = new Map();
  for (const consumer of satelliteByConstantId.values()) chips.set(consumer, (chips.get(consumer) || 0) + 1);
  const nodes = Object.entries(LISTS).flatMap(([key, type]) => (model[key] || [])
    .filter(v => !satelliteByConstantId.has(v.id))
    .map(v => ({ id: v.id, type, position: existingPositions[v.id], measured: measuredSizeByNodeId?.get(v.id), chipCount: chips.get(v.id) || 0 })));
  const typeById = new Map(nodes.map(n => [n.id, n.type]));
  // Include ghosts even when their source is docked. Their footprint is independent.
  for (const [key, type] of Object.entries(LISTS)) for (const v of model[key] || []) typeById.set(v.id, type);
  for (const g of model.graph?.ghosts || []) {
    const type = typeById.get(g.variableId);
    if (!type || type === 'flow') continue; // preserve the existing legacy rendering rules
    const id = toGhostNodeId(g.id);
    nodes.push({ id, type, position: { x: g.x, y: g.y }, measured: measuredSizeByNodeId?.get(id) });
  }
  return nodes;
}

function box(node, position = node.position) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
  const base = nodeDim(node.type, node.measured);
  const chipRow = node.chipCount ? chipRowExtent(node.chipCount) : { width: 0, height: 0 };
  const width = Math.max(base.width, chipRow.width);
  return { x: position.x - (width - base.width) / 2, y: position.y, width, height: base.height + chipRow.height };
}

function touches(a, b, gap = PIN_CLEARANCE) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x
    && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

// Shared rigid-rectangle escape used for nodes and sub-model containers.
export function nearestClearBox(start, blockers, gap = PIN_CLEARANCE) {
  // Fractional lane/measurement coordinates can round an exact contact back
  // inside the same blocker. Step just beyond contact so the bounded search
  // advances instead of exhausting its iterations against that blocker.
  const clearance = gap + 1e-6;
  const candidates = ['right', 'down', 'left', 'up'].map(direction => {
    const p = { ...start };
    for (let i = 0; i <= blockers.length; i++) {
      const hit = blockers.find(b => touches(p, b, gap));
      if (!hit) break;
      if (direction === 'right') p.x = hit.x + hit.width + clearance;
      if (direction === 'left') p.x = hit.x - p.width - clearance;
      if (direction === 'down') p.y = hit.y + hit.height + clearance;
      if (direction === 'up') p.y = hit.y - p.height - clearance;
    }
    return p;
  });
  candidates.sort((a, b) => (Math.abs(a.x - start.x) + Math.abs(a.y - start.y)) - (Math.abs(b.x - start.x) + Math.abs(b.y - start.y)));
  return candidates[0];
}

export function pinnedConflicts(nodes, pinnedIds) {
  const fixed = nodes.filter(n => pinnedIds.has(n.id) && !n.data?.docked && n.type !== 'subModel')
    .map(n => ({ id: n.id, box: box(n) })).filter(n => n.box);
  const conflicts = [];
  for (let i = 0; i < fixed.length; i++) for (let j = i + 1; j < fixed.length; j++) {
    if (touches(fixed[i].box, fixed[j].box, 0)) conflicts.push([fixed[i].id, fixed[j].id]);
  }
  return conflicts;
}

// Repair only placements that hit fixed obstacles. Search four straight
// escape paths; include the other layout outputs as blockers so a repair
// doesn't introduce another node overlap. Pins never get output positions.
export function avoidPinnedObstacles(positions, nodes, pinnedIds) {
  const result = Object.fromEntries(Object.entries(positions).filter(([id]) => !pinnedIds.has(id)));
  const byId = new Map(nodes.map(n => [n.id, n]));
  const fixed = nodes.filter(n => pinnedIds.has(n.id)).map(n => box(n)).filter(Boolean);
  if (!fixed.length) return result;
  const placed = new Map(nodes.map(n => [n.id, box(n, result[n.id] || n.position)]).filter(([, b]) => b));
  for (const [id, original] of Object.entries(result)) {
    const node = byId.get(id);
    const start = node && box(node, original);
    if (!start || !fixed.some(b => touches(start, b))) continue;
    const blockers = [...placed].filter(([other]) => other !== id).map(([, b]) => b);
    const best = nearestClearBox(start, blockers);
    result[id] = { x: original.x + best.x - start.x, y: original.y + best.y - start.y };
    placed.set(id, best);
  }
  return result;
}
