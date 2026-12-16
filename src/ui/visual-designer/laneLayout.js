// SD-aware layered layout with sub-model lanes — Ticket 3 of the Loop
// Canvas Layout series (see docs/decisions/ADR-027-sd-aware-lane-layout.md).
// Pure module, no React/DOM dependency, same convention as autoLayout.js/
// edgeGeometry.js/satellites.js. Replaces generic whole-model dagre as the
// DEFAULT auto-layout for Design view's "Re-layout"/"Re-layout all"
// (VisualDesigner.jsx's handleSDAwareLayout). The Stocks & flows diagram's
// own tidy uses the same lanes over stocks and flows only
// (computeStructureLaneLayout, at the end of this file).
//
// Three layout stages, followed by the Batch 11 fixed-obstacle repair:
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
//     brute-force permutation up to 8 lanes (this module's own bound: NOT
//     the same as the ticket's "4-6", kept as headroom), and by a
//     deterministic local search beyond that, minimizing a minimum-
//     linear-arrangement proxy for total cross-lane edge length (real
//     pixel lengths aren't known until AFTER lanes are placed, which is
//     what this ordering choice determines — the standard graph-drawing
//     substitute for that circularity).
//
// Pinned nodes contribute to structural connectivity but never receive new
// positions. The final wrapper anchors lanes containing pinned primaries
// and reserves pinned footprints before returning unpinned placements.

import { computeAutoLayout } from './autoLayout.js';
import { NODE_SHAPES, DEFAULT_SHAPE, SUBMODEL_PADDING, SUBMODEL_HEADER_HEIGHT, autoPosition, estimatedNodeSizes } from './nodeShapes.js';
import { chipRowExtent, dockedPosition } from './satellites.js';
import { modelLayoutNodes, avoidPinnedObstacles } from './fixedObstacles.js';

const KIND_LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };
const SPINE_GAP = 60;   // vertical gap between stacked stock-flow chains within one lane
// LANE_BORDER_GAP: the gap this layout targets between two lanes' RENDERED
// CONTAINER BORDERS (ADR-030), not between their raw member bounding boxes —
// see stackLanesVertically, which adds SUBMODEL_PADDING/SUBMODEL_HEADER_
// HEIGHT on top of this for whichever side of the gap actually draws a
// container. The old flat LANE_GAP (100px measured between member bounds)
// rendered as 100 − 24 − 24 − 28 = 24px between borders — sometimes
// negative once a docked satellite chip row was involved — because it
// never accounted for that chrome at all.
const LANE_BORDER_GAP = 48;
// AUX_VERTICAL_GAP/AUX_MIN_GAP: parity with computeAutoLayout's own dagre
// nodesep (60) — the old AUX_RANK_STEP (110 flat, ignoring node height —
// 110 minus an 84px-tall auxiliary left only 26px clearance) and AUX_MIN_GAP
// (20) packed this band 3-4x tighter than every other part of the same
// layout for no principled reason.
const AUX_VERTICAL_GAP = 60;  // vertical gap between rank bands, above the spine
const AUX_MIN_GAP = 60;       // padding ADDED to each pair's own half-widths (see the overlap-resolution sweep below) — not a flat gap regardless of node size
const MAX_PERMUTE_LANES = 8; // brute-force ceiling — 8! = 40320, still near-instant; beyond this, heuristicLaneOrder's local search is used instead

function nodeSize(kind, measuredSizeByNodeId, id) {
  const measured = measuredSizeByNodeId?.get(id);
  if (measured?.width && measured?.height) return measured;
  const shape = NODE_SHAPES[kind] || DEFAULT_SHAPE;
  return shape.shape === 'circle' ? { width: shape.diameter, height: shape.diameter } : { width: shape.width, height: shape.height };
}

// A node's LAYOUT footprint — its own rendered size, widened/heightened to
// also reserve a docked satellite chip row (ADR-030) when it's a consumer
// one or more constants dock under (satellites.js's chipRowExtent). The
// chip row is horizontally centered under its consumer (satellites.js's
// dockedPosition), so widening is symmetric: `xInset` is how far the
// effective box extends past the node's own left/right edges on EACH side —
// callers combine it with the node's own `{x,y}` (still its real top-left)
// as `left = x - xInset`, `right = x - xInset + width`. Growing height only
// downward (chips dock below, never above) needs no matching yInset.
// Every prior chip-blind bounds/spacing calculation in this module is the
// direct cause of the "arrowhead lands on the chip row" and "chip row
// crammed against the next lane" defects this ADR fixes.
function effectiveExtent(kind, id, measuredSizeByNodeId, chipCountByConsumerId) {
  const base = nodeSize(kind, measuredSizeByNodeId, id);
  const chipCount = chipCountByConsumerId?.get(id) || 0;
  if (!chipCount) return { width: base.width, height: base.height, xInset: 0 };
  const chipRow = chipRowExtent(chipCount);
  const width = Math.max(base.width, chipRow.width);
  return { width, height: base.height + chipRow.height, xInset: (width - base.width) / 2 };
}

function boundsOf(members, positions, measuredSizeByNodeId, chipCountByConsumerId) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const m of members) {
    const p = positions[m.id];
    if (!p) continue;
    const { width, height, xInset } = effectiveExtent(m.kind, m.id, measuredSizeByNodeId, chipCountByConsumerId);
    const l = p.x - xInset;
    left = Math.min(left, l); top = Math.min(top, p.y);
    right = Math.max(right, l + width); bottom = Math.max(bottom, p.y + height);
  }
  if (left === Infinity) return null;
  return { left, top, right, bottom };
}

// One member's RENDERED box exactly as VisualDesigner.jsx's memberBox
// computes it for refitSubModelContainers: plain node size (live measured
// wins), top-left at the node position — NO chip-row inset, because a
// docked satellite chip is enclosed by the satellite's OWN member box
// below its consumer. boundsOf/effectiveExtent above is for layout
// SPACING; anchoring on it made the aim-point wider than what's drawn.
function drawnMemberBox(kind, id, measuredSizeByNodeId) {
  const measured = measuredSizeByNodeId?.get(id);
  const shape = NODE_SHAPES[kind] || DEFAULT_SHAPE;
  const width  = measured?.width  ?? (shape.shape === 'circle' ? shape.diameter : shape.width);
  const height = measured?.height ?? (shape.shape === 'circle' ? shape.diameter : shape.height);
  return { width, height };
}

// Bounding box over `members` with each member's position taken from
// `resolve(member)` — a function rather than a map, so the anchor side and
// the freshly-laid-out side can run the SAME member set through different
// position sources (the only way the two boxes are guaranteed to differ by
// a pure translation; see computeSDAwareLayout's onlySubModelId branch).
function drawnBoundsOf(members, resolve, measuredSizeByNodeId, anchorIds = null) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const m of members) {
    if (anchorIds && !anchorIds.has(m.id)) continue;
    const p = resolve(m);
    if (!p) continue;
    const { width, height } = drawnMemberBox(m.kind, m.id, measuredSizeByNodeId);
    left = Math.min(left, p.x); top = Math.min(top, p.y);
    right = Math.max(right, p.x + width); bottom = Math.max(bottom, p.y + height);
  }
  if (left === Infinity) return null;
  return { left, top, right, bottom };
}

// Position resolvers for the per-submodel tidy's anchor (the only place
// this module compares "where members are now" against "where the fresh
// layout puts them"): BOTH sides run the same member set through the same
// drawn rule, differing only in position source — `existing` (the canvas's
// current truth) and `layout` (the fresh output, falling back to existing
// for members the layout doesn't touch: pinned, satellite). The drawn rule
// mirrors VisualDesigner.jsx's buildGraphFromModel + applySatelliteDocking
// exactly:
//   • a member with no position in the source renders at autoPosition's
//     index stack — a pipe-connected flow at its endpoints' midpoint
//     instead (same as the build);
//   • a satellite constant renders docked under its consumer, never at
//     its own stored entry (which docking never writes to) — same
//     sibling order as applySatelliteDocking (satelliteByConstantId
//     insertion order, grouped per consumer), and a consumer that is
//     itself missing falls back the same way the build would.
// The old anchor skipped members with no stored entry entirely and read a
// satellite's stale stored position, so the aim-point differed from what
// was drawn and the whole lane (box included) jumped on every tidy.
function lanePositionResolvers(model, { positions, existingPositions, satelliteByConstantId, measuredSizeByNodeId }) {
  const kindById = new Map();
  const indexById = new Map();
  for (const [kind, listKey] of Object.entries(KIND_LIST_KEY)) {
    (model[listKey] || []).forEach((v, i) => { kindById.set(v.id, kind); indexById.set(v.id, i); });
  }
  const siblingsByConsumer = new Map();
  for (const [satId, consumerId] of satelliteByConstantId) {
    if (!siblingsByConsumer.has(consumerId)) siblingsByConsumer.set(consumerId, []);
    siblingsByConsumer.get(consumerId).push(satId);
  }
  const fallbackOf = (m, get) => {
    if (m.kind === 'flow') {
      const f = (model.flows || []).find(x => x.id === m.id);
      const stocks = model.stocks || [];
      const si = f?.sourceStockId ? stocks.findIndex(s => s.id === f.sourceStockId) : -1;
      const di = f?.destStockId ? stocks.findIndex(s => s.id === f.destStockId) : -1;
      if (f && si >= 0 && di >= 0) {
        const sp = get(stocks[si].id) ?? autoPosition('stock', si);
        const dp = get(stocks[di].id) ?? autoPosition('stock', di);
        return { x: (sp.x + dp.x) / 2, y: (sp.y + dp.y) / 2 - 60 };
      }
    }
    return autoPosition(m.kind, indexById.get(m.id) ?? 0);
  };
  function resolver(get) {
    const memo = new Map();
    return (m) => {
      if (memo.has(m.id)) return memo.get(m.id);
      let p = null;
      const consumerId = satelliteByConstantId.get(m.id);
      if (consumerId !== undefined) {
        const consumerKind = kindById.get(consumerId);
        const consumerPos = consumerKind
          ? (get(consumerId) ?? fallbackOf({ id: consumerId, kind: consumerKind }, get))
          : null;
        if (consumerPos) {
          const siblings = siblingsByConsumer.get(consumerId) || [];
          p = dockedPosition(
            { type: consumerKind, position: consumerPos, measured: measuredSizeByNodeId?.get(consumerId) },
            siblings.indexOf(m.id), siblings.length,
          );
        }
      }
      if (!p) p = get(m.id) ?? fallbackOf(m, get);
      memo.set(m.id, p);
      return p;
    };
  }
  return {
    existing: resolver(id => existingPositions[id]),
    layout: resolver(id => positions[id] ?? existingPositions[id]),
  };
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
function stackSpinesVertically(spineLayouts, measuredSizeByNodeId, chipCountByConsumerId) {
  let y = 0;
  const positions = {};
  const kindById = new Map();
  for (const spine of spineLayouts) {
    for (const [id, kind] of spine.kindById) kindById.set(id, kind);
    const ids = Object.keys(spine.positions);
    if (ids.length === 0) continue;
    const members = spine.members.filter(m => spine.positions[m.id]);
    const bounds = boundsOf(members, spine.positions, measuredSizeByNodeId, chipCountByConsumerId);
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

// Places auxiliaries and table functions (by their true rank — both are
// ranked identically here, "fed by causal links, no fixed position of
// their own", ADR-030 fixing table functions' prior total omission from
// this pass) and full-node constants (always one rank beyond the highest
// aux/table-function rank — "the outer edge") in a band above the spine.
// X is the barycenter of a member's neighbors — spine members (fixed) plus
// other aux/table-function/constants, whose positions this function itself
// is computing. A single bottom-up pass only ever sees LOWER-rank
// neighbors already placed (a higher-rank consumer's own position doesn't
// exist yet); real Sugiyama crossing-minimization runs several sweeps,
// alternating direction, refining each rank's order using whatever
// positions the PREVIOUS sweep produced for every neighbor regardless of
// rank. REFINEMENT_PASSES extra top-down/bottom-up sweeps do exactly that
// here. Same-rank siblings are sorted by barycenter (the "ordered within
// rank by barycenter" requirement) then spread apart with a left-to-right
// overlap-resolution sweep sized from each pair's own half-widths (in
// CENTER-space, not the previous version's top-left x — a barycenter or
// gap computed from top-left coordinates is only correct when every
// member at that rank happens to share the same width, true before table
// functions' 76px joined auxiliaries' 84px at a shared rank), not a flat
// gap regardless of node size — and now the EFFECTIVE (chip-row-inclusive)
// width, so a consumer's docked chip row can't collide with its neighbor
// either.
//
// Y is likewise no longer a flat per-rank step: bandHeightByRank sizes each
// band from its OWN members' tallest effective height (chip row included)
// before any X placement happens, then bands stack bottom-aligned with a
// constant AUX_VERTICAL_GAP between them — a rank whose members grew
// taller than NODE_SHAPES' default (a measured size, or a docked chip row)
// pushes every band further out, rather than the old flat AUX_RANK_STEP
// silently eating into whatever clearance a taller node needed.
const REFINEMENT_PASSES = 3;
function layoutAuxiliariesAndConstants(auxiliaries, tableFunctions, constants, spinePositions, spineKindById, intraLaneCausalEdges, pinnedIds, measuredSizeByNodeId, chipCountByConsumerId) {
  const auxUnpinned = auxiliaries.filter(a => !pinnedIds.has(a.id));
  const tfUnpinned = tableFunctions.filter(f => !pinnedIds.has(f.id));
  const constUnpinned = constants.filter(c => !pinnedIds.has(c.id));
  if (auxUnpinned.length === 0 && tfUnpinned.length === 0 && constUnpinned.length === 0) return {};

  const rankedUnpinned = [...auxUnpinned, ...tfUnpinned];
  const memberIds = [...rankedUnpinned.map(a => a.id), ...constUnpinned.map(c => c.id)];
  const rank = computeRanks(memberIds, [...spineKindById.keys()], intraLaneCausalEdges);
  const maxAuxRank = rankedUnpinned.length > 0 ? Math.max(...rankedUnpinned.map(a => rank.get(a.id))) : 0;
  const constantRank = maxAuxRank + 1;

  const spineBounds = boundsOf(
    [...spineKindById.keys()].map(id => ({ id, kind: spineKindById.get(id) })),
    spinePositions, measuredSizeByNodeId, chipCountByConsumerId,
  );
  const spineCenterX = spineBounds ? (spineBounds.left + spineBounds.right) / 2 : 0;
  const spineTop = spineBounds ? spineBounds.top : 0;

  const neighborsById = new Map(memberIds.map(id => [id, []]));
  for (const e of intraLaneCausalEdges) {
    if (neighborsById.has(e.source)) neighborsById.get(e.source).push(e.target);
    if (neighborsById.has(e.target)) neighborsById.get(e.target).push(e.source);
  }

  const kindById = new Map([
    ...auxUnpinned.map(a => [a.id, 'auxiliary']),
    ...tfUnpinned.map(f => [f.id, 'tableFunction']),
    ...constUnpinned.map(c => [c.id, 'constant']),
  ]);
  const spineOrKind = (id) => spineKindById.get(id) ?? kindById.get(id);
  const byRank = new Map();
  for (const id of memberIds) {
    const r = kindById.get(id) === 'constant' ? constantRank : rank.get(id);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r).push(id);
  }
  const sortedRanks = [...byRank.keys()].sort((a, b) => a - b);

  // Bottom-aligned band Y per rank, computed once (independent of the X
  // sweeps below) from each rank's own tallest EFFECTIVE height — see the
  // function comment above.
  const yByRank = new Map();
  let prevTop = spineTop;
  for (const r of sortedRanks) {
    const bandHeight = Math.max(...byRank.get(r).map(id =>
      effectiveExtent(kindById.get(id), id, measuredSizeByNodeId, chipCountByConsumerId).height));
    const y = prevTop - AUX_VERTICAL_GAP - bandHeight;
    yByRank.set(r, y);
    prevTop = y;
  }

  // Neighbor CENTER X (not top-left — a spine/aux/table-function/constant
  // neighbor's own visual center, unaffected by whether IT has a chip row,
  // since a chip row is centered under its consumer and never shifts the
  // consumer's own center).
  function neighborCenterX(nid, priorPositions) {
    const p = spinePositions[nid] ?? priorPositions[nid];
    if (!p) return undefined;
    const kind = spineOrKind(nid);
    return p.x + nodeSize(kind, measuredSizeByNodeId, nid).width / 2;
  }

  function barycenterCenterX(id, priorPositions) {
    const neighborXs = (neighborsById.get(id) || [])
      .map(nid => neighborCenterX(nid, priorPositions))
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
  // top-down-then-bottom-up alternation. Every position this sweep
  // PRODUCES is still keyed by top-left `x` (the shape every other caller
  // in this module expects) — only the intermediate barycenter/gap math
  // happens in center-space.
  function sweep(ranksInOrder, priorPositions) {
    const next = {};
    for (const r of ranksInOrder) {
      const idsAtRank = byRank.get(r);
      const withCenter = idsAtRank
        .map(id => ({ id, centerX: barycenterCenterX(id, { ...priorPositions, ...next }) }))
        .sort((a, b) => a.centerX - b.centerX);
      for (let i = 1; i < withCenter.length; i++) {
        const prevExt = effectiveExtent(kindById.get(withCenter[i - 1].id), withCenter[i - 1].id, measuredSizeByNodeId, chipCountByConsumerId);
        const curExt = effectiveExtent(kindById.get(withCenter[i].id), withCenter[i].id, measuredSizeByNodeId, chipCountByConsumerId);
        const minGap = prevExt.width / 2 + curExt.width / 2 + AUX_MIN_GAP;
        if (withCenter[i].centerX - withCenter[i - 1].centerX < minGap) withCenter[i].centerX = withCenter[i - 1].centerX + minGap;
      }
      const y = yByRank.get(r);
      for (const { id, centerX } of withCenter) {
        const baseWidth = nodeSize(kindById.get(id), measuredSizeByNodeId, id).width;
        next[id] = { x: centerX - baseWidth / 2, y };
      }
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
export function buildCrossLaneWeights(model, laneOf) {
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

// Minimum-linear-arrangement proxy: the lane order minimizing
// sum(weight * |index_i - index_j|) over every cross-lane-connected pair —
// the standard substitute for "minimize total cross-lane edge length" when
// actual pixel lengths aren't knowable until an order (and therefore each
// lane's X/Y offset) is already chosen. lanes.length <= 1 has only one
// possible order. Up to MAX_PERMUTE_LANES every order is tried (exact);
// beyond it a deterministic local search runs instead (heuristicLaneOrder
// below) — 9! is already 363k orders and 12! is 479M, so the brute force
// is never widened.
export function laneOrderCost(order, crossLaneWeights) {
  let total = 0;
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      const key = [order[i], order[j]].sort().join('|');
      total += (crossLaneWeights.get(key) || 0) * (j - i);
    }
  }
  return total;
}

// preferredOrder (layout stream A1, from model.layoutHints.subModelOrder): the
// order the modeller or the AI wants. It never overrides cost. It only decides
// between orders that cost the same (the smallest total displacement from the
// preferred positions wins), and it is the starting order for the heuristic
// above MAX_PERMUTE_LANES. Lanes not in preferredOrder keep their input order
// at the end.
export function rankLanes(lanes, preferredOrder) {
  const rank = new Map((preferredOrder || []).map((id, i) => [id, i]));
  return lanes.map((id, i) => ({ id, i })).sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : Infinity) - (rank.has(b.id) ? rank.get(b.id) : Infinity) || a.i - b.i).map(x => x.id);
}

export function computeLaneOrder(lanes, crossLaneWeights, preferredOrder = null) {
  if (lanes.length <= 1) return lanes;
  const start = preferredOrder ? rankLanes(lanes, preferredOrder) : lanes;
  if (lanes.length > MAX_PERMUTE_LANES) return heuristicLaneOrder(start, crossLaneWeights);
  const rank = new Map(start.map((id, i) => [id, i]));
  const displacement = order => order.reduce((sum, id, i) => sum + Math.abs(i - rank.get(id)), 0);
  let best = start.slice();
  let bestCost = laneOrderCost(best, crossLaneWeights);
  let bestDisplacement = displacement(best);
  const working = start.slice();
  function permute(k) {
    if (k === working.length) {
      const c = laneOrderCost(working, crossLaneWeights);
      if (c < bestCost) {
        bestCost = c; best = working.slice(); bestDisplacement = displacement(best);
      } else if (c === bestCost && preferredOrder) {
        const d = displacement(working);
        if (d < bestDisplacement) { best = working.slice(); bestDisplacement = d; }
      }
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

// The heuristic below works on lane indices and a dense weight matrix
// rather than the "a|b" key Map, so a cost evaluation is plain array
// arithmetic (the Map lookups dominated the run time on 30 lanes).
function weightMatrix(lanes, crossLaneWeights) {
  return lanes.map(a => lanes.map(b => (a === b ? 0 : crossLaneWeights.get([a, b].sort().join('|')) || 0)));
}

function indexOrderCost(order, w) {
  let total = 0;
  for (let i = 0; i < order.length; i++) {
    const row = w[order[i]];
    for (let j = i + 1; j < order.length; j++) total += row[order[j]] * (j - i);
  }
  return total;
}

// Greedy seed for the local search: start from the lane with the most
// cross-lane weight, then repeatedly take the unplaced lane most strongly
// connected to the lanes already placed, adding it at whichever end of the
// row costs less. Every tie goes to the earlier lane in input order (and
// to the right-hand end), so the seed is deterministic.
function greedyLaneSeed(w) {
  const n = w.length;
  const total = w.map(row => row.reduce((sum, x) => sum + x, 0));
  let first = 0;
  for (let i = 1; i < n; i++) if (total[i] > total[first]) first = i;
  let row = [first];
  const unplaced = [];
  for (let i = 0; i < n; i++) if (i !== first) unplaced.push(i);
  while (unplaced.length > 0) {
    let pick = 0;
    let pickWeight = -1;
    unplaced.forEach((lane, k) => {
      const weight = row.reduce((sum, placed) => sum + w[lane][placed], 0);
      if (weight > pickWeight) { pick = k; pickWeight = weight; }
    });
    const [lane] = unplaced.splice(pick, 1);
    const right = [...row, lane];
    const left = [lane, ...row];
    row = indexOrderCost(left, w) < indexOrderCost(right, w) ? left : right;
  }
  return row;
}

const MAX_LANE_SEARCH_PASSES = 50; // safety cap only; each pass must strictly lower the cost, so the search converges long before this

// Local search from a starting order: try every pairwise swap, every
// single-lane move to another position and every segment reversal, keep
// any change that strictly lowers the cost, and repeat until a full pass
// finds nothing. Strict improvement means a zero-weight model never moves.
function improveLaneOrder(start, w) {
  let order = start.slice();
  let cost = indexOrderCost(order, w);
  const tryOrder = candidate => {
    const c = indexOrderCost(candidate, w);
    if (c >= cost) return false;
    order = candidate;
    cost = c;
    return true;
  };
  for (let pass = 0; pass < MAX_LANE_SEARCH_PASSES; pass++) {
    let improved = false;
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const swapped = order.slice();
        [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
        if (tryOrder(swapped)) { improved = true; continue; }
        const reversed = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        if (tryOrder(reversed)) { improved = true; continue; }
        for (const [from, to] of [[i, j], [j, i]]) {
          const moved = order.slice();
          const [lane] = moved.splice(from, 1);
          moved.splice(to, 0, lane);
          if (tryOrder(moved)) { improved = true; break; }
        }
      }
    }
    if (!improved) break;
  }
  return { order, cost };
}

// Beyond MAX_PERMUTE_LANES: local search from two starts, the input order
// and the greedy seed, keeping whichever ends cheaper (the input-order run
// wins a tie). Never worse than the input order, and deterministic.
export function heuristicLaneOrder(lanes, crossLaneWeights) {
  const w = weightMatrix(lanes, crossLaneWeights);
  const fromInput = improveLaneOrder(lanes.map((_, i) => i), w);
  const fromGreedy = improveLaneOrder(greedyLaneSeed(w), w);
  const best = fromGreedy.cost < fromInput.cost ? fromGreedy : fromInput;
  return best.order.map(i => lanes[i]);
}

// Normalizes a lane's local positions to start at y=0 (its own top edge)
// then stacks lanes top-to-bottom in `order`, each flush-left at x=0. A
// lane contributing zero positions (fully pinned, or an ungrouped/`null`
// bucket that happened to be empty) consumes no vertical space.
//
// The gap ABOVE each placed lane (skipped for the very first one) is
// LANE_BORDER_GAP plus whichever side of it actually draws sub-model
// container chrome (ADR-030) — the ungrouped/`null` bucket draws no
// container at all, so it contributes none. This is what makes
// LANE_BORDER_GAP the gap between rendered CONTAINER BORDERS rather than,
// as the old flat LANE_GAP was, a gap between member bounding boxes that
// container chrome then silently ate into (sometimes past zero).
function stackLanesVertically(order, laneLocalById, kindByIdByLane, measuredSizeByNodeId, chipCountByConsumerId) {
  const positions = {};
  let cursorBottom = null; // previous lane's bottom edge, in output space
  let prevWasReal = false;
  for (const laneId of order) {
    const local = laneLocalById.get(laneId) || {};
    const ids = Object.keys(local);
    if (ids.length === 0) continue;
    const kindById = kindByIdByLane.get(laneId);
    const members = ids.map(id => ({ id, kind: kindById.get(id) }));
    const bounds = boundsOf(members, local, measuredSizeByNodeId, chipCountByConsumerId);
    const isReal = laneId !== null;
    const gap = cursorBottom === null ? 0
      : LANE_BORDER_GAP + (prevWasReal ? SUBMODEL_PADDING : 0) + (isReal ? SUBMODEL_PADDING + SUBMODEL_HEADER_HEIGHT : 0);
    const top = (cursorBottom ?? 0) + gap;
    const dy = top - bounds.top;
    for (const id of ids) positions[id] = { x: local[id].x, y: local[id].y + dy };
    cursorBottom = top + (bounds.bottom - bounds.top);
    prevWasReal = isReal;
  }
  return positions;
}

// Computes one lane's full local layout (spines stacked, then auxiliaries/
// table functions/constants placed relative to them) — the unit both the
// whole-model pass and the per-submodel "re-layout this lane" command
// share.
function layoutOneLane(group, model, pinnedIds, measuredSizeByNodeId, chipCountByConsumerId) {
  const components = findStockFlowComponents(group.stocks, group.flows);
  const spineLayouts = components.map(c => layoutSpine(c, pinnedIds, measuredSizeByNodeId));
  const { positions: spinePositions, kindById: spineKindById } = stackSpinesVertically(spineLayouts, measuredSizeByNodeId, chipCountByConsumerId);

  // tableFunctions included (ADR-030) — omitted here previously, which left
  // them unpositioned (stuck wherever they last were, or the crude
  // autoPosition() index-stacking fallback) AND absent from the lane's own
  // bounding box, so a lane's stack gap was computed as if they didn't
  // exist even while they visually did.
  const laneMemberIds = new Set([...group.stocks, ...group.flows, ...group.auxiliaries, ...group.constants, ...group.tableFunctions].map(v => v.id));
  // model.causalLinks entries are {fromId, toId}, not {source, target} —
  // remapped immediately so computeRanks/layoutAuxiliariesAndConstants
  // below (which use {source, target}, matching the same shape
  // computeAutoLayout's own edge input already uses everywhere else in
  // this codebase) don't silently no-op reading undefined fields.
  const intraLaneCausalEdges = (model.causalLinks || [])
    .filter(l => laneMemberIds.has(l.fromId) && laneMemberIds.has(l.toId))
    .map(l => ({ source: l.fromId, target: l.toId }));
  const auxConstPositions = layoutAuxiliariesAndConstants(
    group.auxiliaries, group.tableFunctions, group.constants, spinePositions, spineKindById, intraLaneCausalEdges, pinnedIds, measuredSizeByNodeId, chipCountByConsumerId,
  );

  const kindById = new Map(spineKindById);
  for (const a of group.auxiliaries) kindById.set(a.id, 'auxiliary');
  for (const f of group.tableFunctions) kindById.set(f.id, 'tableFunction');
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
// out fresh anchored where its members currently RENDER on canvas (the
// drawn rule — stored position, build fallback, or docked chip — see
// lanePositionResolvers) rather than the full lane order/stack pass —
// "re-layout this sub-model" without moving anything else. Without
// onlySubModelId the full stack pass runs, and its output is anchored by
// the same rule (bounds top-left preserved), so a whole-model tidy
// re-arranges lanes relative to each other without relocating the
// diagram on screen.
function computeUnconstrainedLaneLayout(model, {
  pinnedIds = new Set(),
  measuredSizeByNodeId = null,
  satelliteByConstantId = new Map(),
  existingPositions = {},
  onlySubModelId,
  anchorIds = null,
} = {}) {
  const excluded = new Set([...pinnedIds, ...satelliteByConstantId.keys()]);
  // ADR-030: how many satellite constants dock under each consumer id —
  // the single input effectiveExtent needs to reserve a docked chip row's
  // footprint everywhere this module measures or spaces a node. Built once
  // here (satelliteByConstantId is already the classifySatelliteConstants
  // output the caller computed) rather than per-lane, since a consumer and
  // its satellite can sit in different lanes.
  const chipCountByConsumerId = new Map();
  for (const consumerId of satelliteByConstantId.values()) {
    chipCountByConsumerId.set(consumerId, (chipCountByConsumerId.get(consumerId) || 0) + 1);
  }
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
    const { positions } = layoutOneLane(group, model, excluded, measuredSizeByNodeId, chipCountByConsumerId);
    // Anchor to wherever this lane's members currently RENDER (the drawn
    // rule both bounds below share — see lanePositionResolvers), so
    // re-tidying one lane re-arranges content inside the box without
    // moving the box relative to every other lane on the canvas. Running
    // the SAME anchorMembers set through both resolvers keeps dx/dy a pure
    // translation even with pinned members or docked satellites present
    // (those resolve identically on both sides and cancel).
    const anchorMembers = [
      ...group.stocks.map(s => ({ id: s.id, kind: 'stock' })), ...group.flows.map(f => ({ id: f.id, kind: 'flow' })),
      ...group.auxiliaries.map(a => ({ id: a.id, kind: 'auxiliary' })), ...group.constants.map(c => ({ id: c.id, kind: 'constant' })),
      ...group.tableFunctions.map(f => ({ id: f.id, kind: 'tableFunction' })),
    ];
    const { existing: existingOf, layout: layoutOf } = lanePositionResolvers(model, {
      positions, existingPositions, satelliteByConstantId, measuredSizeByNodeId,
    });
    const anchorBounds = drawnBoundsOf(anchorMembers, existingOf, measuredSizeByNodeId, anchorIds);
    const localBounds = drawnBoundsOf(anchorMembers, layoutOf, measuredSizeByNodeId, anchorIds);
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
    const { positions, kindById } = layoutOneLane(groups.get(laneId), model, excluded, measuredSizeByNodeId, chipCountByConsumerId);
    laneLocalById.set(laneId, positions);
    kindByIdByLane.set(laneId, kindById);
  }

  // The `null` (ungrouped) bucket, if present, is never part of the
  // lane-order search (there's no real sub-model to visually reorder) —
  // always placed last, after every real lane's chosen order.
  const realLaneIds = nonEmptyLaneIds.filter(id => id !== null);
  const laneOf = new Map();
  for (const [laneId, group] of groups) {
    for (const v of [...group.stocks, ...group.flows, ...group.auxiliaries, ...group.constants, ...group.tableFunctions]) laneOf.set(v.id, laneId);
  }
  const crossLaneWeights = buildCrossLaneWeights(model, laneOf);
  const order = [...computeLaneOrder(realLaneIds, crossLaneWeights, Array.isArray(model.layoutHints?.subModelOrder) ? model.layoutHints.subModelOrder : null), ...(nonEmptyLaneIds.includes(null) ? [null] : [])];

  const stacked = stackLanesVertically(order, laneLocalById, kindByIdByLane, measuredSizeByNodeId, chipCountByConsumerId);
  // Anchor the whole stack where the diagram currently renders — the SAME
  // pure-translation rule the onlySubModelId branch above uses (run the
  // identical member set through both position resolvers, so anything the
  // stack doesn't emit resolves to the same existing point on both sides
  // and cancels). Lanes still re-arrange RELATIVE to each other (order,
  // stacking), but a whole-model tidy no longer slides the entire model
  // across the canvas to the top-left origin, which is what it did before:
  // stackLanesVertically starts its first lane at 0 and dagre local
  // coordinates start near 0, so the output was origin-anchored no matter
  // where the model actually sat on screen. Same drawn-rule caveat as
  // below: anchorBounds must read positions exactly as VisualDesigner
  // draws them (stored, build fallback, docked chip), or the aim-point
  // differs from what's rendered and the model still jumps.
  const anchorMembers = [];
  for (const laneId of nonEmptyLaneIds) {
    const g = groups.get(laneId);
    anchorMembers.push(
      ...g.stocks.map(s => ({ id: s.id, kind: 'stock' })), ...g.flows.map(f => ({ id: f.id, kind: 'flow' })),
      ...g.auxiliaries.map(a => ({ id: a.id, kind: 'auxiliary' })), ...g.constants.map(c => ({ id: c.id, kind: 'constant' })),
      ...g.tableFunctions.map(f => ({ id: f.id, kind: 'tableFunction' })),
    );
  }
  const { existing: existingOf, layout: layoutOf } = lanePositionResolvers(model, {
    positions: stacked, existingPositions, satelliteByConstantId, measuredSizeByNodeId,
  });
  const anchorBounds = drawnBoundsOf(anchorMembers, existingOf, measuredSizeByNodeId, anchorIds);
  const stackedBounds = drawnBoundsOf(anchorMembers, layoutOf, measuredSizeByNodeId, anchorIds);
  if (!anchorBounds || !stackedBounds) return stacked;
  const dx = anchorBounds.left - stackedBounds.left;
  const dy = anchorBounds.top - stackedBounds.top;
  if (dx === 0 && dy === 0) return stacked;
  const shifted = {};
  for (const [id, p] of Object.entries(stacked)) shifted[id] = { x: p.x + dx, y: p.y + dy };
  return shifted;
}

// Keep lanes with pinned primaries anchored in place rather than translating
// them with the whole stack. Internal tidy still operates on unpinned members.
export function computeSDAwareLayout(model, options = {}) {
  const { pinnedIds = new Set(model.graph?.pinnedIds || []), existingPositions = pinnedIds.size ? (model.graph?.nodes || {}) : {}, satelliteByConstantId = new Map(), onlySubModelId } = options;
  // Measured sizes win; before a node has drawn, a stock with units is
  // spaced at its taller drawn height rather than NODE_SHAPES' default.
  const measuredSizeByNodeId = estimatedNodeSizes(model, options.measuredSizeByNodeId);
  const layoutOptions = { ...options, pinnedIds, existingPositions, measuredSizeByNodeId };
  const positions = computeUnconstrainedLaneLayout(model, layoutOptions);
  if (!pinnedIds.size) return positions;
  if (onlySubModelId === undefined) {
    for (const [laneId, group] of groupBySubModel(model)) {
      if (laneId === null) continue;
      const members = [...group.stocks, ...group.flows, ...group.auxiliaries, ...group.constants, ...group.tableFunctions];
      if (!members.some(v => pinnedIds.has(v.id) && !satelliteByConstantId.has(v.id))) continue;
      Object.assign(positions, computeUnconstrainedLaneLayout(model, { ...layoutOptions, onlySubModelId: laneId }));
    }
  }
  return avoidPinnedObstacles(positions, modelLayoutNodes(model, { existingPositions, measuredSizeByNodeId, satelliteByConstantId }), pinnedIds);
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

// The Stocks & flows diagram's tidy: the same sub-model lanes as the Full
// diagram's, over stocks and flows only. It used to be one dagre pass over
// every stock and flow in the model, which ignored sub-models, so their
// containers (drawn around wherever their members landed) overlapped one
// another. Causal links between stocks and flows still decide the lane
// order. Returns stock/flow positions for graph.structureNodes; pinned ids
// (graph.structurePinnedIds) are left out, as in computeSDAwareLayout.
// hiddenSubModelIds: when any are hidden, each shown lane is tidied in place
// (anchored on existingPositions), so the hidden ones and the space they
// take are untouched — the same rule as the Full diagram's tidy.
// onlySubModelId: tidy just this lane's stocks/flows where it sits (the
// structure view's "Tidy this sub-model"), honored whether or not any
// sub-models are hidden — without this passthrough the entry point below
// silently fell through to the whole-diagram tidy.
export function computeStructureLaneLayout(model, {
  pinnedIds = new Set(),
  measuredSizeByNodeId = null,
  existingPositions = {},
  hiddenSubModelIds = null,
  onlySubModelId,
} = {}) {
  const ids = new Set([...(model.stocks || []), ...(model.flows || [])].map(v => v.id));
  const structureOnly = {
    ...model,
    auxiliaries: [], constants: [], tableFunctions: [],
    causalLinks: (model.causalLinks || []).filter(l => ids.has(l.fromId) && ids.has(l.toId)),
  };
  const opts = { pinnedIds, measuredSizeByNodeId, existingPositions };
  if (onlySubModelId !== undefined) return computeSDAwareLayout(structureOnly, { ...opts, onlySubModelId });
  if (!hiddenSubModelIds || hiddenSubModelIds.size === 0) return computeSDAwareLayout(structureOnly, opts);
  const laneIds = new Set([...(model.stocks || []), ...(model.flows || [])].map(v => v.subModelId || null));
  const positions = {};
  for (const laneId of laneIds) {
    if (hiddenSubModelIds.has(laneId)) continue;
    Object.assign(positions, computeSDAwareLayout(structureOnly, { ...opts, onlySubModelId: laneId }));
  }
  return positions;
}
