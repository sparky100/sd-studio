// Pure layout-quality assessment for the canvas hint. It reuses the same
// geometry and visibility-aware input as layoutMetrics.js, so "overlapping"
// and "too close" mean exactly what the Layout menu's tidy preview means.
//
// The hint is advice, not a validator warning: it never edits the model,
// changes a layout or creates a ghost. A real overlap always counts; a model
// whose nodes merely sit close (under TIGHT_CLEARANCE_THRESHOLD) only earns a
// hint once it is large enough that the crowding is a pattern rather than a
// deliberately compact small diagram.

import {
  buildLayoutMetricsInput, computeLayoutMetrics, rectsOverlap, rectGap, TIGHT_CLEARANCE_THRESHOLD,
} from './layoutMetrics.js';

export const LAYOUT_QUALITY_HINT_KEY = 'layoutQuality';
export const LAYOUT_QUALITY_MIN_NODES = 6;
export const LAYOUT_QUALITY_MIN_TIGHT_PAIRS = 3;

const VARIABLE_LISTS = {
  stocks: 'stock',
  flows: 'flow',
  auxiliaries: 'auxiliary',
  constants: 'constant',
  tableFunctions: 'tableFunction',
};

function emptyAssessment() {
  return {
    show: false,
    nodeCount: 0,
    overlapCount: 0,
    tightPairCount: 0,
    crampedPairCount: 0,
    problemPairCount: 0,
    pinnedProblemCount: 0,
    pinnedOnly: false,
    canPreview: false,
  };
}

// model: a model_json document. options:
//  - positions: position map (defaults to model.graph.nodes)
//  - hiddenIds: Set/iterable of variable ids currently not drawn
//  - visibleKinds: Set/iterable of kinds currently drawn (null = all)
//  - pinnedIds: ids tidy will leave in place (defaults to model.graph.pinnedIds)
//  - measuredSizeByNodeId / satelliteByConstantId / chipCountByConsumerId:
//    forwarded to buildLayoutMetricsInput, matching the canvas's own metrics.
//  - minNodesForTightHint / minTightPairsForHint: the "sufficiently large"
//    rule for tight-only hints; overlaps are always reported.
export function assessLayoutQuality(model, {
  positions = model?.graph?.nodes || {},
  hiddenIds = null,
  visibleKinds = null,
  pinnedIds = model?.graph?.pinnedIds || [],
  measuredSizeByNodeId = null,
  satelliteByConstantId = null,
  chipCountByConsumerId = null,
  minNodesForTightHint = LAYOUT_QUALITY_MIN_NODES,
  minTightPairsForHint = LAYOUT_QUALITY_MIN_TIGHT_PAIRS,
} = {}) {
  if (!model) return emptyAssessment();

  const hidden = hiddenIds instanceof Set ? hiddenIds : new Set(hiddenIds || []);
  const visible = visibleKinds == null ? null : (visibleKinds instanceof Set ? visibleKinds : new Set(visibleKinds));
  const kindById = new Map();
  for (const [listKey, kind] of Object.entries(VARIABLE_LISTS)) {
    for (const variable of model[listKey] || []) kindById.set(variable.id, kind);
  }

  // A variable with no stored position is skipped, never guessed at
  // (layoutMetrics' own contract); hidden/hidden-kind variables are removed
  // from the position map before the input is built.
  const visiblePositions = {};
  for (const [id, position] of Object.entries(positions || {})) {
    if (!position) continue;
    const kind = kindById.get(id);
    if (!kind || hidden.has(id)) continue;
    if (visible && !visible.has(kind)) continue;
    visiblePositions[id] = position;
  }

  const allGhosts = model.graph?.ghosts || [];
  const ghosts = allGhosts.filter(ghost => {
    if (!ghost || hidden.has(ghost.variableId)) return false;
    const kind = kindById.get(ghost.variableId);
    if (!kind) return false;
    if (visible && !visible.has(kind)) return false;
    return true;
  });
  const filteredModel = ghosts.length === allGhosts.length
    ? model
    : { ...model, graph: { ...(model.graph || {}), ghosts } };

  const input = buildLayoutMetricsInput(filteredModel, visiblePositions, {
    satelliteByConstantId,
    measuredSizeByNodeId,
    chipCountByConsumerId,
  });
  const metrics = computeLayoutMetrics(input);
  const pins = pinnedIds instanceof Set ? pinnedIds : new Set(pinnedIds || []);

  let problemPairCount = 0;
  let pinnedProblemCount = 0;
  for (let i = 0; i < input.nodes.length; i++) {
    for (let j = i + 1; j < input.nodes.length; j++) {
      const a = input.nodes[i];
      const b = input.nodes[j];
      const overlap = rectsOverlap(a, b);
      const tight = rectGap(a, b) < TIGHT_CLEARANCE_THRESHOLD;
      if (!overlap && !tight) continue;
      problemPairCount++;
      // Tidy excludes pinned nodes from the layout and treats them as fixed
      // obstacles, so only a pair where BOTH ends are pinned is genuinely
      // beyond tidy's reach.
      if (pins.has(a.id) && pins.has(b.id)) pinnedProblemCount++;
    }
  }

  const overlapCount = metrics.nodeOverlapCount;
  // Overlap implies a negative clearance, so every overlapping pair is also
  // in tightPairCount; keep the two ideas separately labelable in the hint.
  const crampedPairCount = Math.max(0, metrics.tightPairCount - overlapCount);
  const show = overlapCount > 0
    || (metrics.nodeCount >= minNodesForTightHint && metrics.tightPairCount >= minTightPairsForHint);
  const pinnedOnly = show && problemPairCount > 0 && pinnedProblemCount === problemPairCount;

  return {
    show,
    nodeCount: metrics.nodeCount,
    overlapCount,
    tightPairCount: metrics.tightPairCount,
    crampedPairCount,
    problemPairCount,
    pinnedProblemCount,
    pinnedOnly,
    canPreview: show && !pinnedOnly,
  };
}
