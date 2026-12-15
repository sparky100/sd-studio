// Layout quality metrics — pure geometry, no React/DOM dependency, same
// convention as autoLayout.js/edgeGeometry.js/alignmentGuides.js. Exists to
// give the Loop Canvas Layout ticket series (see docs/decisions/ADR-025 and
// layout-baseline.md at the repo root) a quantitative before/after for every
// change: without a number, "does this layout change actually help" is a
// guess. Zero effect on rendering, the model schema, or engine behavior —
// this module only ever reads a model + a position map, never writes either.
//
// Two-function split, same separation autoLayout.js already uses between
// computeAutoLayout (pure geometry) and its model-aware callers:
//  - computeLayoutMetrics: pure geometry over a plain {nodes, edges} shape.
//  - buildLayoutMetricsInput: the one model-aware adapter, extracting that
//    shape from a model + a position map (model.graph.nodes, or any other
//    map in the same {[id]: {x,y}} shape — e.g. a live canvas snapshot).

import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';
import { buildGhostNodes, buildInstancesByVariableId, resolveNearestInstancePair, primaryInstancesOnly } from './ghosts.js';
import { chipRowExtent } from './satellites.js';

// kind -> model list key, restricted to the kinds that get a position/edge
// at all — annotations, sub-model containers, and ghosts are all excluded
// deliberately: this measures the RAW dependency graph's layout quality
// (the thing every ticket in the series is trying to improve), not the
// declutter machinery (satellites, lanes, ghost rerouting) later tickets
// layer on top of it. Re-running this same module after each ticket lands
// is exactly how their acceptance criteria ("crossings must drop") gets
// verified.
const KIND_LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

function nodeDim(kind) {
  const shape = NODE_SHAPES[kind] || DEFAULT_SHAPE;
  return shape.shape === 'circle' ? { width: shape.diameter, height: shape.diameter } : { width: shape.width, height: shape.height };
}

// Same effective-footprint convention as laneLayout.js's effectiveExtent
// (ADR-030): a measured size overrides the NODE_SHAPES default when
// available, and a docked satellite chip row widens/heightens the
// effective box so THIS module's own overlap/clearance metrics can
// finally see collisions the original NODE_SHAPES-only, chip-blind sizing
// caused (see this file's own header comment and ADR-030's own root cause
// — layout-baseline.md read "0 overlaps" while the rendered canvas
// didn't, precisely because layout and metric shared the same blind spot
// this closes). `xInset` keeps the widening centered on the node's own x,
// matching how a chip row actually renders — centered under its consumer,
// hanging only below it, never shifting the consumer's own left edge more
// than the right.
function effectiveNodeDim(kind, id, measuredSizeByNodeId, chipCountByConsumerId) {
  const measured = measuredSizeByNodeId?.get(id);
  const base = (measured?.width && measured?.height) ? measured : nodeDim(kind);
  const chipCount = chipCountByConsumerId?.get(id) || 0;
  if (!chipCount) return { width: base.width, height: base.height, xInset: 0 };
  const chipRow = chipRowExtent(chipCount);
  const width = Math.max(base.width, chipRow.width);
  return { width, height: base.height + chipRow.height, xInset: (width - base.width) / 2 };
}

// model: a model_json document. positions: a {[id]: {x,y}} map — typically
// model.graph.nodes, but any map in that shape works (a live canvas
// snapshot, a freshly computed layout that hasn't been persisted yet).
//
// A variable with no entry in `positions` is skipped entirely rather than
// guessed at (buildGraphFromModel's own autoPosition() fallback lives in
// VisualDesigner.jsx and isn't duplicated here) — this module is meant to
// be called against a model that's actually been laid out (post
// auto-layout, or post a real editing session), not a bare freshly-created
// one. A model with an incomplete position map under-counts rather than
// silently fabricating positions that were never actually rendered.
//
// Edges are the raw dependency graph: every structural stock<->flow pipe,
// plus every causalLink, exactly the edge set buildGraphFromModel draws
// before any ghost/collapse rerouting is applied — see the KIND_LIST_KEY
// comment above for why.
//
// satelliteByConstantId (optional, Ticket 2's classifySatelliteConstants —
// see satellites.js — a Map<constantId, consumerId>): a docked satellite
// constant is skipped as a node entirely, not merely resized — it's no
// longer an independent point on the canvas for crossing/overlap purposes,
// the same way a collapsed sub-model's members were already excluded from
// this module's original scope (see the KIND_LIST_KEY comment). Its edge
// to its consumer is never pushed as a dangling reference either — the
// pushEdge guard below already drops any edge touching an unpositioned
// node, which a skipped satellite now always is. Any OTHER edge that
// happened to touch that constant (a rare hand-drawn extra causal link —
// satellite status only ever counts EQUATION references) drops out the
// same way; there's nowhere left for it to visually terminate once the
// constant itself isn't rendered as its own node, matching how a collapsed
// sub-model member's edges are handled. Omitting this parameter (the Ticket
// 1 default) reproduces the exact pre-Ticket-2 baseline, unaffected by
// docking — required for layout-baseline.md's Phase 0 to stay meaningful
// as a fixed historical comparison point.
// measuredSizeByNodeId/chipCountByConsumerId (both optional, ADR-030): same
// live-measurement-wins and chip-row-reservation convention as
// laneLayout.js's effectiveExtent — omitting either reproduces the exact
// pre-ADR-030 NODE_SHAPES-only, chip-blind sizing every earlier phase's
// numbers were computed with, so Phase 0-3 stay meaningful as fixed
// historical comparison points; passing them (Phase 4 on) is what lets
// nodeOverlapCount/minNodeClearance/tightPairCount finally see what the
// canvas actually renders.
export function buildLayoutMetricsInput(model, positions, { satelliteByConstantId = null, measuredSizeByNodeId = null, chipCountByConsumerId = null } = {}) {
  const pos = positions || {};
  const nodes = [];
  const subModelById = new Map();
  const kindByVariableId = new Map();
  for (const [kind, listKey] of Object.entries(KIND_LIST_KEY)) {
    for (const v of (model[listKey] || [])) {
      if (satelliteByConstantId?.has(v.id)) continue;
      subModelById.set(v.id, v.subModelId || null);
      kindByVariableId.set(v.id, kind);
      const p = pos[v.id];
      if (!p) continue;
      const { width, height, xInset } = effectiveNodeDim(kind, v.id, measuredSizeByNodeId, chipCountByConsumerId);
      nodes.push({ id: v.id, x: p.x - xInset, y: p.y, width, height });
    }
  }

  // Ghost placements (ADR-015) redirect a dependency edge to whichever
  // physical instance sits nearest each endpoint — Ticket 4 (ADR-028) needs
  // this module to measure that REROUTED graph, not just the raw one,
  // since shortening/un-crossing specific edges is the entire point of
  // auto-ghosting. Reuses ghosts.js's own production resolver
  // (buildInstancesByVariableId/resolveNearestInstancePair) rather than
  // reimplementing "which instance is nearest" a second time — React-Flow-
  // shaped stand-ins are built just for that call (type/position only;
  // nodeCenter falls back to NODE_SHAPES for both, the same dims nodeDim
  // uses below, so there's no second sizing convention in play). A model
  // with no graph.ghosts (every fixture through Phase 2) is a fully
  // backward-compatible no-op: buildInstancesByVariableId degrades to
  // exactly one instance per variable and resolveNearestInstancePair's own
  // documented fast path returns the primary id verbatim, so Phase 0-2's
  // numbers are provably unaffected by this addition.
  const ghostEntries = model.graph?.ghosts || [];
  let instancesByVariableId = null;
  let pipeInstancesByVariableId = null;
  if (ghostEntries.length > 0) {
    const rfPrimaries = nodes.map(n => ({ id: n.id, type: kindByVariableId.get(n.id), position: { x: n.x, y: n.y } }));
    const ghostNodes = buildGhostNodes(model);
    instancesByVariableId = buildInstancesByVariableId([...rfPrimaries, ...ghostNodes], model);
    // Pipes never resolve to a stock's value-only alias (ADR-043), the
    // same rule VisualDesigner.jsx's ghostAwareEdges applies.
    pipeInstancesByVariableId = primaryInstancesOnly(instancesByVariableId);
    for (const g of ghostNodes) {
      const kind = kindByVariableId.get(g.data.variableId);
      if (!kind) continue; // dangling ghost entry — buildGhostNodes already guards the common case, defensive only
      const { width, height } = nodeDim(kind);
      nodes.push({ id: g.id, x: g.position.x, y: g.position.y, width, height });
    }
  }

  const positioned = new Set(nodes.map(n => n.id));
  const edges = [];
  function pushEdge(rawSource, rawTarget, isPipe = false) {
    let source = rawSource;
    let target = rawTarget;
    if (instancesByVariableId) {
      const resolved = resolveNearestInstancePair(rawSource, rawTarget, isPipe ? pipeInstancesByVariableId : instancesByVariableId);
      source = resolved.sourceNodeId;
      target = resolved.targetNodeId;
    }
    if (!source || !target || !positioned.has(source) || !positioned.has(target)) return;
    // crossesSubModel reflects the REAL variables' own sub-model identity,
    // never a ghost stand-in's (a ghost has no subModelId of its own) — a
    // ghost-rerouted edge that now visually terminates inside the same lane
    // it crosses INTO still logically crosses a sub-model boundary, exactly
    // as it did before rerouting; only its rendered path/length/crossings
    // change.
    const sSub = subModelById.get(rawSource);
    const tSub = subModelById.get(rawTarget);
    edges.push({ source, target, crossesSubModel: !!sSub && !!tSub && sSub !== tSub });
  }
  for (const f of (model.flows || [])) {
    pushEdge(f.sourceStockId, f.id, true);
    pushEdge(f.id, f.destStockId, true);
  }
  for (const l of (model.causalLinks || [])) pushEdge(l.fromId, l.toId);

  return { nodes, edges };
}

function center(n) {
  return { x: n.x + n.width / 2, y: n.y + n.height / 2 };
}

// Orientation of the ordered triple (a, b, c): >0 counter-clockwise, <0
// clockwise, 0 collinear. Standard building block for segment-intersection
// tests (e.g. Cormen et al.).
function orientation(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a, b, p) {
  return Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
}

// True if segments p1p2 and p3p4 properly or collinearly intersect. Not
// trying to be a general-purpose computational-geometry library — this is
// scoped to exactly what a crossing-count metric needs (general position is
// the overwhelmingly common case for laid-out node centers; the collinear
// fallback below just keeps a degenerate exactly-overlapping case from
// silently reporting "no crossing").
function segmentsIntersect(p1, p2, p3, p4) {
  const o1 = orientation(p1, p2, p3);
  const o2 = orientation(p1, p2, p4);
  const o3 = orientation(p3, p4, p1);
  const o4 = orientation(p3, p4, p2);
  if (o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) {
    return (o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0);
  }
  // Collinear/degenerate cases: true only if a shared line segment actually
  // overlaps a shared endpoint's neighborhood.
  if (o1 === 0 && onSegment(p1, p2, p3)) return true;
  if (o2 === 0 && onSegment(p1, p2, p4)) return true;
  if (o3 === 0 && onSegment(p3, p4, p1)) return true;
  if (o4 === 0 && onSegment(p3, p4, p2)) return true;
  return false;
}

export function rectsOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

// The standard axis-aligned-rect gap: the LARGER of the two axes' own
// separation (positive = a real gap on that axis; negative = the rects
// overlap along it). Two non-overlapping rects separated on either axis
// yield a positive true clearance; two rects overlapping on BOTH axes
// yield a negative value equal to the SHALLOWER axis' own penetration
// depth — i.e. the minimum push-out distance that would resolve the
// overlap, the same quantity a SAT-style collision resolver would use.
// This is what makes minNodeClearance below meaningfully negative for a
// real overlap, not just "less positive."
export function rectGap(a, b) {
  const dxGap = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
  const dyGap = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
  return Math.max(dxGap, dyGap);
}

// Below this clearance, two nodes read as "crammed together" even though
// they don't technically overlap (nodeOverlapCount's own strict AABP test
// is 0) — the exact complaint layout-baseline.md's own "0 overlaps" was
// blind to (ADR-030). 24px matches this codebase's existing convention
// for "a real gap" (autoGhosting.js's CLEAR_MARGIN, nodeShapes.js's
// SUBMODEL_PADDING).
export const TIGHT_CLEARANCE_THRESHOLD = 24;

// nodes: [{id, x, y, width, height}] (top-left + size, the same convention
// alignmentGuides.js's nodeBounds and SelectionToolbar.jsx's nodeBounds
// already use). edges: [{source, target, crossesSubModel}].
//
// Every geometric metric below treats an edge as a STRAIGHT line between
// its two endpoint centers, not the actual rendered curve (edgeGeometry.js's
// floating bezier, with its bow/parallel-fan/oppose-pipe adjustments — see
// that file's own comment on why routing exists at all). That's a
// deliberate simplification, not an oversight: replicating the exact
// rendered curve here would make this module track edgeGeometry.js's
// cosmetic tuning instead of the actual layout topology the tickets are
// trying to improve, and a curve's bow only ever pulls two lines further
// apart, never closer — so a straight-line crossing count is a reasonable
// (if slightly pessimistic) proxy, stable across the exact bow constants
// changing for unrelated cosmetic reasons.
export function computeLayoutMetrics({ nodes, edges }) {
  const nodeById = new Map(nodes.map(n => [n.id, n]));

  let totalEdgeLength = 0;
  let crossSubModelEdgeCount = 0;
  const validEdges = [];
  for (const e of edges) {
    const s = nodeById.get(e.source);
    const t = nodeById.get(e.target);
    if (!s || !t) continue; // defensive — buildLayoutMetricsInput already filters these out
    validEdges.push(e);
    const sc = center(s);
    const tc = center(t);
    totalEdgeLength += Math.hypot(tc.x - sc.x, tc.y - sc.y);
    if (e.crossesSubModel) crossSubModelEdgeCount++;
  }

  let edgeCrossings = 0;
  for (let i = 0; i < validEdges.length; i++) {
    for (let j = i + 1; j < validEdges.length; j++) {
      const e1 = validEdges[i];
      const e2 = validEdges[j];
      // Edges sharing an endpoint meet there by construction — that's not
      // a "crossing" in the graph-drawing sense (standard convention in
      // crossing-number literature), and without this exclusion every hub
      // variable's fan of edges would inflate the count with meaningless
      // shared-origin "intersections".
      if (e1.source === e2.source || e1.source === e2.target || e1.target === e2.source || e1.target === e2.target) continue;
      const s1 = center(nodeById.get(e1.source));
      const t1 = center(nodeById.get(e1.target));
      const s2 = center(nodeById.get(e2.source));
      const t2 = center(nodeById.get(e2.target));
      if (segmentsIntersect(s1, t1, s2, t2)) edgeCrossings++;
    }
  }

  let nodeOverlapCount = 0;
  let tightPairCount = 0;
  // null (not 0/Infinity) with fewer than 2 nodes -- "clearance" is
  // undefined when there's nothing to be close to, same reasoning
  // layoutPipeline.js's hasMeaningfulLayout uses for a single-variable
  // model's coordinate spread.
  let minNodeClearance = null;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (rectsOverlap(nodes[i], nodes[j])) nodeOverlapCount++;
      const gap = rectGap(nodes[i], nodes[j]);
      if (minNodeClearance === null || gap < minNodeClearance) minNodeClearance = gap;
      if (gap < TIGHT_CLEARANCE_THRESHOLD) tightPairCount++;
    }
  }

  return {
    nodeCount: nodes.length,
    edgeCount: validEdges.length,
    edgeCrossings,
    totalEdgeLength: Math.round(totalEdgeLength),
    crossSubModelEdgeCount,
    nodeOverlapCount,
    minNodeClearance: minNodeClearance === null ? null : Math.round(minNodeClearance),
    tightPairCount,
  };
}
