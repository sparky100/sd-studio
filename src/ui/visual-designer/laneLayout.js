// SD-aware layered layout with sub-model lanes — Ticket 3 of the Loop
// Canvas Layout series (see docs/decisions/ADR-027-sd-aware-lane-layout.md).
// Pure module, no React/DOM dependency, same convention as autoLayout.js/
// edgeGeometry.js/satellites.js. Replaces generic whole-model dagre as the
// DEFAULT auto-layout for Design view's "Re-layout"/"Re-layout all"
// (VisualDesigner.jsx's handleSDAwareLayout) — the Amounts+Flows view's own
// scoped stock/flow-only relayout keeps using plain computeAutoLayout
// unchanged, since that view deliberately ignores sub-models entirely.
//
// Three stages, matching the ticket's own algorithm spec:
//  1. Spine extraction (extractStockFlowSpines) — connected components of
//     each lane's own stock<->flow pipe graph, each laid out left-to-right
//     via computeAutoLayout (dagre), multiple components stacked vertically.
//  2. Auxiliary/constant placement (layoutAuxiliariesAndConstants) — a
//     hand-rolled Sugiyama-style pass: longest-path rank from causal-link
//     inputs (Kahn's algorithm), positioned in a band ABOVE the lane's
//     spine (rank 1 closest, higher rank further out), X from the
//     barycenter of already-positioned neighbors, ties broken by a 1D
//     overlap-resolution sweep (the "ordered within rank by barycenter"
//     requirement). Full-node constants use the exact same mechanism, one
//     rank beyond the highest auxiliary rank — "the outer edge of the
//     lane, near their consumers" (the barycenter keeps them roughly
//     above/near whatever they feed; only the Y distance is pinned
//     outermost, not the X).
//  3. Lane arrangement (computeLaneOrder + stackLanesVertically) — lanes
//     stacked top-to-bottom (not side-by-side: a lane's OWN content
//     already reads left-to-right via its spine, so stacking vertically
//     gives every lane full horizontal width instead of one ever-widening
//     strip — the standard "swim lane" convention). Order chosen by
//     brute-force permutation (this module's own bound: NOT the same 8
//     the ticket's "4-6" quotes, kept as headroom) minimizing a minimum-
//     linear-arrangement proxy for total cross-lane edge length (real
//     pixel lengths aren't known until AFTER lanes are placed, which is
//     what this ordering choice determines — the standard graph-drawing
//     substitute for that circularity).
//
// Pinned nodes (ADR-026) are invisible to every stage here, the same "hard
// exclude" treatment VisualDesigner.jsx's handleAutoLayout already gives
// them: a pinned node contributes to STRUCTURAL connectivity (which spine
// component a flow belongs to) but is never assigned a new position by
// this module. The returned positions map simply has no entry for it, so
// the caller's existing merge-back (`{...existing, ...positions}`)
// preserves whatever it already had — this module never needs to know or
// reconcile a pinned node's absolute position at all.

import { computeAutoLayout } from './autoLayout.js';
import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';

const KIND_LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };
const SPINE_GAP = 60;   // vertical gap between stacked stock-flow chains within one lane
const LANE_GAP = 100;   // vertical gap between stacked lanes
const AUX_RANK_STEP = 110; // vertical distance per rank, above the spine (auxiliary circles are up to 84px tall — this leaves clearance)
const AUX_MIN_GAP = 20;    // padding ADDED to each pair's own half-widths (see the overlap-resolution sweep below) — not a flat gap regardless of node size
const MAX_PERMUTE_LANES = 8; // brute-force ceiling — 8! = 40320, still near-instant; beyond this, input order is kept (documented limitation, not a crash)

function nodeSize(kind, measuredSizeByNodeId, id) {
  const measured = measuredSizeByNodeId?.get(id);
  if (measured?.width && measured?.height) return measured;
  const shape = NODE_SHAPES[kind] || DEFAULT_SHAPE;
  return shape.shape === 'circle' ? { width: shape.diameter, height: shape.diameter } : { width: shape.width, height: shape.height };
}

function boundsOf(members, positions, measuredSizeByNodeId) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const m of members) {
    const p = positions[m.id];
    if (!p) continue;
    const { width, height } = nodeSize(m.kind, measuredSizeByNodeId, m.id);
    left = Math.min(left, p.x); top = Math.min(top, p.y);
    right = Math.max(right, p.x + width); bottom = Math.max(bottom, p.y + height);
  }
  if (left === Infinity) return null;
  return { left, top, right, bottom };
}

// Partitions every stock/flow/auxiliary/constant/tableFunction by
// subModelId — a model with no sub-models at all (or any ungrouped
// member) puts everything/them under the `null` key, which
// computeSDAwareLayout treats as one more lane with no visible container
// (buildSubModelContainers already only ever draws a container for a REAL
// model.subModels registry entry — this module doesn't need to special-
// case that, it falls out for free).
export function groupBySubModel(model) {
  const groups = new Map();
  function bucket(id) {
    if (!groups.has(id)) groups.set(id, { stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [] });
    return groups.get(id);
  }
  for (const [, listKey] of Object.entries(KIND_LIST_KEY)) {
    for (const v of (model[listKey] || [])) bucket(v.subModelId || null)[listKey].push(v);
  }
  return groups;
}

// Connected components of the (stocks ∪ flows) pipe graph within one
// lane — each is one "spine" (a cloud→valve→stock→valve→...→cloud chain,
// or a branching tree/small DAG if a stock has multiple in/out flows).
// Deterministic component order (first-appearance in the model's own
// array order) so re-running layout on an unchanged model is stable.
export function findStockFlowComponents(stocks, flows) {
  const parent = new Map();
  function find(x) { let r = x; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(x) !== r) { const next = parent.get(x); parent.set(x, r); x = next; } return r; }
  function union(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); }
  const stockIds = new Set(stocks.map(s => s.id));
  for (const s of stocks) parent.set(s.id, s.id);
  for (const f of flows) parent.set(f.id, f.id);
  for (const f of flows) {
    if (f.sourceStockId && stockIds.has(f.sourceStockId)) union(f.id, f.sourceStockId);
    if (f.destStockId && stockIds.has(f.destStockId)) union(f.id, f.destStockId);
  }
  const byRoot = new Map();
  const order = new Map([...stocks, ...flows].map((v, i) => [v.id, i]));
  for (const s of stocks) { const r = find(s.id); if (!byRoot.has(r)) byRoot.set(r, { stocks: [], flows: [] }); byRoot.get(r).stocks.push(s); }
  for (const f of flows) { const r = find(f.id); if (!byRoot.has(r)) byRoot.set(r, { stocks: [], flows: [] }); byRoot.get(r).flows.push(f); }
  return [...byRoot.values()].sort((a, b) => {
    const aMin = Math.min(...[...a.stocks, ...a.flows].map(v => order.get(v.id)));
    const bMin = Math.min(...[...b.stocks, ...b.flows].map(v => order.get(v.id)));
    return aMin - bMin;
  });
}

// Lays out one spine left-to-right (dagre, rankdir LR, pipes weighted —
// weight itself doesn't matter here since a spine's edges are ALL pipes,
// unlike the whole-model computeAutoLayout call this replaces) and
// returns its LOCAL positions (some arbitrary origin dagre chose) plus a
// {kind} lookup for sizing. Pinned members are excluded from the dagre
// call entirely (see module comment) — if that empties the component,
// this returns no positions for it (nothing new to place).
function layoutSpine(component, pinnedIds, measuredSizeByNodeId) {
  const members = [...component.stocks.map(s => ({ id: s.id, kind: 'stock' })), ...component.flows.map(f => ({ id: f.id, kind: 'flow' }))];
  const unpinned = members.filter(m => !pinnedIds.has(m.id));
  const kindById = new Map(members.map(m => [m.id, m.kind]));
  if (unpinned.length === 0) return { positions: {}, kindById, members };
  const edges = [];
  for (const f of component.flows) {
    if (f.sourceStockId && !pinnedIds.has(f.sourceStockId)) edges.push({ source: f.sourceStockId, target: f.id, weight: 3 });
    if (f.destStockId && !pinnedIds.has(f.destStockId)) edges.push({ source: f.id, target: f.destStockId, weight: 3 });
  }
  const dims = unpinned.map(m => ({ id: m.id, kind: m.kind, size: measuredSizeByNodeId?.get(m.id) }));
  const positions = computeAutoLayout(dims, edges, { rankdir: 'LR' });
  return { positions, kindById, members };
}

// Stacks a lane's spines top-to-bottom, each internally unchanged
// (left-to-right chain from layoutSpine), flush-left at x=0 — the classic
// swim-lane look. A spine that contributed zero positions (fully pinned,
// or genuinely empty) is skipped and consumes no vertical space.
function stackSpinesVertically(spineLayouts, measuredSizeByNodeId) {
  let y = 0;
  const positions = {};
  const kindById = new Map();
  for (const spine of spineLayouts) {
    for (const [id, kind] of spine.kindById) kindById.set(id, kind);
    const ids = Object.keys(spine.positions);
    if (ids.length === 0) continue;
    const members = spine.members.filter(m => spine.positions[m.id]);
    const bounds = boundsOf(members, spine.positions, measuredSizeByNodeId);
    const dx = -bounds.left;
    const dy = y - bounds.top;
    for (const id of ids) positions[id] = { x: spine.positions[id].x + dx, y: spine.positions[id].y + dy };
    y += (bounds.bottom - bounds.top) + SPINE_GAP;
  }
  return { positions, kindById, height: Math.max(0, y - SPINE_GAP) };
}

// Longest-path rank from any causal-link source (a member with no
// intra-lane inbound causal edge) via Kahn's algorithm — this IS the
// "Sugiyama-style layering by dependency rank" the ticket asks for; dagre
// computes the same thing internally for its own rank assignment, but
// hand-rolling it here keeps aux/constant placement decoupled from the
// spine's already-fixed positions (feeding everything to one dagre call
// would let it reflow the spine too, undoing stage 1). A causal cycle
// among auxiliaries (rare but not impossible) leaves any node the
// traversal never reaches at rank 0 — a defensible degenerate fallback,
// not a crash.
//
// spineIds (the lane's own stock/flow ids) are included as fixed rank-0
// SOURCES, not as nodes being ranked — an auxiliary fed directly by a
// stock/flow (the overwhelmingly common case: most auxiliaries reference
// the spine itself, not another auxiliary) must land at rank 1, one step
// above the spine, not rank 0 alongside it. Restricting indegree tracking
// to only rankedIds (the earlier version of this function) silently
// dropped every spine-sourced edge and piled EVERY auxiliary onto the
// spine's own row — caught by this ticket's own fixture validation before
// landing, not a theoretical concern.
function computeRanks(rankedIds, spineIds, intraLaneEdges) {
  const allIds = new Set([...rankedIds, ...spineIds]);
  const rankedIdSet = new Set(rankedIds);
  const adj = new Map([...allIds].map(id => [id, []]));
  const indeg = new Map([...allIds].map(id => [id, 0]));
  for (const e of intraLaneEdges) {
    if (!adj.has(e.source) || !adj.has(e.target)) continue;
    if (!rankedIdSet.has(e.target)) continue; // only aux/const targets are ranked — an edge INTO the spine (rare) doesn't move the spine
    adj.get(e.source).push(e.target);
    indeg.set(e.target, indeg.get(e.target) + 1);
  }
  const rank = new Map([...allIds].map(id => [id, 0]));
  // Every spineId always starts here (no edge above ever targets one, so
  // its indegree stays 0) — that's what keeps it fixed at rank 0 without
  // itself being "ranked". A ranked (aux/const) id with indegree 0 is a
  // genuine orphan (no spine or aux/const predecessor at all within this
  // lane) and reasonably defaults to rank 0 too, right at the spine's row.
  const queue = [...allIds].filter(id => indeg.get(id) === 0);
  const remaining = new Map(indeg);
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i];
    for (const v of adj.get(u)) {
      rank.set(v, Math.max(rank.get(v), rank.get(u) + 1));
      remaining.set(v, remaining.get(v) - 1);
      if (remaining.get(v) === 0) queue.push(v);
    }
  }
  // Rank 0 is the spine's OWN row — an aux/const id landing here (no
  // causal predecessor the traversal above ever counted) would render
  // exactly on top of the spine, not merely "close to" it. That happens
  // for a genuine orphan, but also for a real, positioned dependency this
  // traversal simply can't see: a docked satellite constant (ADR-026) —
  // excluded from `spineIds`/`rankedIds` entirely since it has no
  // independent position of its own to rank, so a member fed ONLY by one
  // never gets its indegree incremented. Either way, every ranked (aux/
  // const) id gets pushed to at least rank 1 — only actual spine members
  // are allowed to stay at rank 0.
  for (const id of rankedIdSet) rank.set(id, Math.max(rank.get(id), 1));
  return rank;
}

// Places auxiliaries (by their true rank) and full-node constants (always
// one rank beyond the highest auxiliary rank — "the outer edge") in a
// band above the spine. X is the barycenter of a member's neighbors —
// spine members (fixed) plus other aux/constants, whose positions this
// function itself is computing. A single bottom-up pass only ever sees
// LOWER-rank neighbors already placed (a higher-rank consumer's own
// position doesn't exist yet); real Sugiyama crossing-minimization runs
// several sweeps, alternating direction, refining each rank's order using
// whatever positions the PREVIOUS sweep produced for every neighbor
// regardless of rank. REFINEMENT_PASSES extra top-down/bottom-up sweeps
// do exactly that here. Same-rank siblings are sorted by barycenter (the
// "ordered within rank by barycenter" requirement) then spread apart with
// a left-to-right overlap-resolution sweep sized from each pair's own
// half-widths, not a flat gap regardless of node size.
const REFINEMENT_PASSES = 3;
function layoutAuxiliariesAndConstants(auxiliaries, constants, spinePositions, spineKindById, intraLaneCausalEdges, pinnedIds, measuredSizeByNodeId) {
  const auxUnpinned = auxiliaries.filter(a => !pinnedIds.has(a.id));
  const constUnpinned = constants.filter(c => !pinnedIds.has(c.id));
  if (auxUnpinned.length === 0 && constUnpinned.length === 0) return {};

  const memberIds = [...auxUnpinned.map(a => a.id), ...constUnpinned.map(c => c.id)];
  const rank = computeRanks(memberIds, [...spineKindById.keys()], intraLaneCausalEdges);
  const maxAuxRank = auxUnpinned.length > 0 ? Math.max(...auxUnpinned.map(a => rank.get(a.id))) : 0;
  const constantRank = maxAuxRank + 1;

  const spineBounds = boundsOf(
    [...spineKindById.keys()].map(id => ({ id, kind: spineKindById.get(id) })),
    spinePositions, measuredSizeByNodeId,
  );
  const spineCenterX = spineBounds ? (spineBounds.left + spineBounds.right) / 2 : 0;
  const spineTop = spineBounds ? spineBounds.top : 0;

  const neighborsById = new Map(memberIds.map(id => [id, []]));
  for (const e of intraLaneCausalEdges) {
    if (neighborsById.has(e.source)) neighborsById.get(e.source).push(e.target);
    if (neighborsById.has(e.target)) neighborsById.get(e.target).push(e.source);
  }

  const kindById = new Map([...auxUnpinned.map(a => [a.id, 'auxiliary']), ...constUnpinned.map(c => [c.id, 'constant'])]);
  const byRank = new Map();
  for (const id of memberIds) {
    const r = kindById.get(id) === 'constant' ? constantRank : rank.get(id);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r).push(id);
  }
  const sortedRanks = [...byRank.keys()].sort((a, b) => a - b);

  function barycenterX(id, priorPositions) {
    const neighborXs = (neighborsById.get(id) || [])
      .map(nid => spinePositions[nid]?.x ?? priorPositions[nid]?.x)
      .filter(x => x !== undefined);
    if (neighborXs.length === 0) return spineCenterX;
    return neighborXs.reduce((a, b) => a + b, 0) / neighborXs.length;
  }

  // One sweep over `ranksInOrder`, reading neighbor X from `priorPositions`
  // (the previous sweep's full result — so, unlike the very first sweep,
  // a higher-rank neighbor's position IS visible) and writing a fresh
  // result. The very first call passes an empty `priorPositions`, which
  // makes every not-yet-placed-in-THIS-sweep neighbor fall back to
  // spineCenterX — equivalent to "bottom-up, lower ranks only" for that
  // first pass specifically, matching a real Sugiyama method's own
  // top-down-then-bottom-up alternation.
  function sweep(ranksInOrder, priorPositions) {
    const next = {};
    for (const r of ranksInOrder) {
      const idsAtRank = byRank.get(r);
      const withX = idsAtRank.map(id => ({ id, x: barycenterX(id, { ...priorPositions, ...next }) })).sort((a, b) => a.x - b.x);
      for (let i = 1; i < withX.length; i++) {
        const prevWidth = nodeSize(kindById.get(withX[i - 1].id), measuredSizeByNodeId, withX[i - 1].id).width;
        const curWidth = nodeSize(kindById.get(withX[i].id), measuredSizeByNodeId, withX[i].id).width;
        const minGap = prevWidth / 2 + curWidth / 2 + AUX_MIN_GAP;
        if (withX[i].x - withX[i - 1].x < minGap) withX[i].x = withX[i - 1].x + minGap;
      }
      const y = spineTop - r * AUX_RANK_STEP;
      for (const { id, x } of withX) next[id] = { x, y };
    }
    return next;
  }

  let positions = sweep(sortedRanks, {});
  for (let pass = 0; pass < REFINEMENT_PASSES; pass++) {
    const order = pass % 2 === 0 ? [...sortedRanks].reverse() : sortedRanks;
    positions = sweep(order, positions);
  }
  return positions;
}

// Builds Map<"laneA|laneB" (lane ids sorted), weight> from every causal
// link (and any structurally-cross-lane pipe, a rare edge case — a flow
// and its stock are almost always in the same sub-model, but the schema
// doesn't forbid otherwise) whose two ends sit in different lanes.
function buildCrossLaneWeights(model, laneOf) {
  const weights = new Map();
  function add(a, b) {
    if (a === b || a == null || b == null) return;
    const key = [a, b].sort().join('|');
    weights.set(key, (weights.get(key) || 0) + 1);
  }
  for (const l of (model.causalLinks || [])) add(laneOf.get(l.fromId), laneOf.get(l.toId));
  for (const f of (model.flows || [])) {
    if (f.sourceStockId) add(laneOf.get(f.sourceStockId), laneOf.get(f.id));
    if (f.destStockId) add(laneOf.get(f.id), laneOf.get(f.destStockId));
  }
  return weights;
}

// Minimum-linear-arrangement proxy: brute-force the lane order minimizing
// sum(weight * |index_i - index_j|) over every cross-lane-connected pair —
// the standard substitute for "minimize total cross-lane edge length" when
// actual pixel lengths aren't knowable until an order (and therefore each
// lane's X/Y offset) is already chosen. lanes.length <= 1 has only one
// possible order; beyond MAX_PERMUTE_LANES the input order is kept
// unchanged rather than searched (documented, not a crash — the ticket's
// own stated range is 4-6 lanes, comfortably under this module's ceiling).
export function computeLaneOrder(lanes, crossLaneWeights) {
  if (lanes.length <= 1 || lanes.length > MAX_PERMUTE_LANES) return lanes;
  function cost(order) {
    let total = 0;
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const key = [order[i], order[j]].sort().join('|');
        total += (crossLaneWeights.get(key) || 0) * (j - i);
      }
    }
    return total;
  }
  let best = lanes.slice();
  let bestCost = cost(best);
  const working = lanes.slice();
  function permute(k) {
    if (k === working.length) {
      const c = cost(working);
      if (c < bestCost) { bestCost = c; best = working.slice(); }
      return;
    }
    for (let i = k; i < working.length; i++) {
      [working[k], working[i]] = [working[i], working[k]];
      permute(k + 1);
      [working[k], working[i]] = [working[i], working[k]];
    }
  }
  permute(0);
  return best;
}

// Normalizes a lane's local positions to start at y=0 (its own top edge)
// then stacks lanes top-to-bottom in `order`, each flush-left at x=0. A
// lane contributing zero positions (fully pinned, or an ungrouped/`null`
// bucket that happened to be empty) consumes no vertical space.
function stackLanesVertically(order, laneLocalById, kindByIdByLane, measuredSizeByNodeId) {
  let y = 0;
  const positions = {};
  for (const laneId of order) {
    const local = laneLocalById.get(laneId) || {};
    const ids = Object.keys(local);
    if (ids.length === 0) continue;
    const kindById = kindByIdByLane.get(laneId);
    const members = ids.map(id => ({ id, kind: kindById.get(id) }));
    const bounds = boundsOf(members, local, measuredSizeByNodeId);
    const dy = y - bounds.top;
    for (const id of ids) positions[id] = { x: local[id].x, y: local[id].y + dy };
    y += (bounds.bottom - bounds.top) + LANE_GAP;
  }
  return positions;
}

// Computes one lane's full local layout (spines stacked, then auxiliaries/
// constants placed relative to them) — the unit both the whole-model pass
// and the per-submodel "re-layout this lane" command share.
function layoutOneLane(group, model, pinnedIds, measuredSizeByNodeId) {
  const components = findStockFlowComponents(group.stocks, group.flows);
  const spineLayouts = components.map(c => layoutSpine(c, pinnedIds, measuredSizeByNodeId));
  const { positions: spinePositions, kindById: spineKindById } = stackSpinesVertically(spineLayouts, measuredSizeByNodeId);

  const laneMemberIds = new Set([...group.stocks, ...group.flows, ...group.auxiliaries, ...group.constants].map(v => v.id));
  // model.causalLinks entries are {fromId, toId}, not {source, target} —
  // remapped immediately so computeRanks/layoutAuxiliariesAndConstants
  // below (which use {source, target}, matching the same shape
  // computeAutoLayout's own edge input already uses everywhere else in
  // this codebase) don't silently no-op reading undefined fields.
  const intraLaneCausalEdges = (model.causalLinks || [])
    .filter(l => laneMemberIds.has(l.fromId) && laneMemberIds.has(l.toId))
    .map(l => ({ source: l.fromId, target: l.toId }));
  const auxConstPositions = layoutAuxiliariesAndConstants(
    group.auxiliaries, group.constants, spinePositions, spineKindById, intraLaneCausalEdges, pinnedIds, measuredSizeByNodeId,
  );

  const kindById = new Map(spineKindById);
  for (const a of group.auxiliaries) kindById.set(a.id, 'auxiliary');
  for (const c of group.constants) kindById.set(c.id, 'constant');
  return { positions: { ...spinePositions, ...auxConstPositions }, kindById };
}

// Top-level entry point. model: the current model. pinnedIds: Set<string>
// (VisualDesigner.jsx passes graph.pinnedIds). measuredSizeByNodeId:
// optional Map<id,{width,height}>, same live-measurement-wins convention
// every other layout/geometry function in this codebase already follows.
// satelliteByConstantId: docked constants (ADR-026) are excluded from
// every stage the exact same way handleAutoLayout already excludes
// them — they have no independent position for this algorithm to compute
// either. onlySubModelId: when set, only that lane is (re)computed, laid
// out fresh at its OWN current on-canvas anchor (existingPositions'
// bounding box for that lane) rather than the full lane order/stack pass —
// "re-layout this sub-model" without moving anything else.
export function computeSDAwareLayout(model, {
  pinnedIds = new Set(),
  measuredSizeByNodeId = null,
  satelliteByConstantId = new Map(),
  existingPositions = {},
  onlySubModelId,
} = {}) {
  const excluded = new Set([...pinnedIds, ...satelliteByConstantId.keys()]);
  const groups = groupBySubModel(model);
  // Non-empty groups only — an empty entry (a registered sub-model with no
  // members) has nothing to lay out, same "container exists only if it has
  // members" rule buildSubModelContainers already applies.
  const nonEmptyLaneIds = [...groups.entries()]
    .filter(([, g]) => g.stocks.length + g.flows.length + g.auxiliaries.length + g.constants.length + g.tableFunctions.length > 0)
    .map(([id]) => id);

  if (onlySubModelId !== undefined) {
    const group = groups.get(onlySubModelId);
    if (!group) return {};
    const { positions, kindById } = layoutOneLane(group, model, excluded, measuredSizeByNodeId);
    // Anchor to wherever this lane's members currently sit (their existing
    // graph.nodes bounding box), so re-tidying one lane doesn't relocate it
    // relative to every other lane on the canvas.
    const anchorMembers = [
      ...group.stocks.map(s => ({ id: s.id, kind: 'stock' })), ...group.flows.map(f => ({ id: f.id, kind: 'flow' })),
      ...group.auxiliaries.map(a => ({ id: a.id, kind: 'auxiliary' })), ...group.constants.map(c => ({ id: c.id, kind: 'constant' })),
    ];
    const anchorBounds = boundsOf(anchorMembers, existingPositions, measuredSizeByNodeId);
    const localBounds = boundsOf([...kindById.keys()].map(id => ({ id, kind: kindById.get(id) })), positions, measuredSizeByNodeId);
    if (!anchorBounds || !localBounds) return positions;
    const dx = anchorBounds.left - localBounds.left;
    const dy = anchorBounds.top - localBounds.top;
    const shifted = {};
    for (const [id, p] of Object.entries(positions)) shifted[id] = { x: p.x + dx, y: p.y + dy };
    return shifted;
  }

  const laneLocalById = new Map();
  const kindByIdByLane = new Map();
  for (const laneId of nonEmptyLaneIds) {
    const { positions, kindById } = layoutOneLane(groups.get(laneId), model, excluded, measuredSizeByNodeId);
    laneLocalById.set(laneId, positions);
    kindByIdByLane.set(laneId, kindById);
  }

  // The `null` (ungrouped) bucket, if present, is never part of the
  // permutation search (there's no real sub-model to visually reorder) —
  // always placed last, after every real lane's chosen order.
  const realLaneIds = nonEmptyLaneIds.filter(id => id !== null);
  const laneOf = new Map();
  for (const [laneId, group] of groups) {
    for (const v of [...group.stocks, ...group.flows, ...group.auxiliaries, ...group.constants]) laneOf.set(v.id, laneId);
  }
  const crossLaneWeights = buildCrossLaneWeights(model, laneOf);
  const order = [...computeLaneOrder(realLaneIds, crossLaneWeights), ...(nonEmptyLaneIds.includes(null) ? [null] : [])];

  return stackLanesVertically(order, laneLocalById, kindByIdByLane, measuredSizeByNodeId);
}

// A rendered edge crosses a lane boundary when both ends carry a REAL
// subModelId and they differ — an edge touching an ungrouped (no
// subModelId at all) variable is never "crossing" anything, same rule
// layoutMetrics.js's own crossesSubModel column already uses. Extracted
// as its own pure predicate (rather than left inline in VisualDesigner.
// jsx's edge-building map) so it's directly testable — edge DOM rendering
// itself doesn't happen under this repo's jsdom test setup at all (no
// existing test in this codebase asserts an edge's PRESENCE, only its
// absence — ResizeObserver never fires under jsdom, so React Flow's
// internal node registration never completes and every edge component
// early-returns null), so the underlying decision needs a path to
// verification that doesn't depend on that.
export function edgeCrossesLane(sourceSubModelId, targetSubModelId) {
  return !!sourceSubModelId && !!targetSubModelId && sourceSubModelId !== targetSubModelId;
}
