// Auto-ghost policy — Ticket 4 of the "Loop Canvas Layout" series (see
// docs/decisions/ADR-028-auto-ghosting.md). Decides which already-ghostable
// variables (ghosts.js's ghostableKind: stock/auxiliary/constant/
// tableFunction — a stock's ghost is a value-only alias, ADR-043, and gets
// the cross-sub-model rule only; flows are never ghosted) should get an EXTRA placement near a cluster of consumers currently only
// reached via a long causal-link line, and computes where that placement
// should sit. Pure module, no React/DOM — same pattern as laneLayout.js/
// satellites.js. Reuses ghosts.js's existing `model.graph.ghosts` shape
// (`{id, variableId, x, y}`, ADR-015) completely unchanged; this module only
// decides WHICH ghosts get auto-created and WHERE, never a new schema.

import { ghostableKind } from './ghosts.js';
import { findVariableReferences } from '../../engine/variableUsage.js';
import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';
import { chipRowExtent } from './satellites.js';

// "referenced by 3+ equations" per the ticket's own stated policy.
export const DENSE_REFERENCE_THRESHOLD = 3;

// Offset from the consumer-cluster centroid so a fresh auto-ghost never
// lands exactly on top of a consumer node — same small-offset convention
// addGhostAtOffset (VisualDesigner.jsx) already uses for the manual
// "Add ghost here" action.
const AUTO_GHOST_OFFSET = 30;

const GHOSTABLE_LIST_KEYS = ['stocks', 'auxiliaries', 'constants', 'tableFunctions'];
const ALL_VARIABLE_LIST_KEYS = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];
const LIST_KEY_TO_KIND = { stocks: 'stock', flows: 'flow', auxiliaries: 'auxiliary', constants: 'constant', tableFunctions: 'tableFunction' };

// Map<variableId, subModelId|null> across every variable kind — a
// referencing item can be a stock/flow/auxiliary (findVariableReferences'
// only equation-bearing kinds), so this covers all of them, not just the
// ghostable ones.
function buildSubModelIndex(model) {
  const map = new Map();
  for (const key of ALL_VARIABLE_LIST_KEYS) {
    for (const v of model[key] || []) map.set(v.id, v.subModelId ?? null);
  }
  return map;
}

// Map<variableId, kind> — needed only for sizing a placement's collision
// box (findClearPosition below); NODE_SHAPES is keyed by this same kind
// string.
function buildKindIndex(model) {
  const map = new Map();
  for (const key of ALL_VARIABLE_LIST_KEYS) {
    for (const v of model[key] || []) map.set(v.id, LIST_KEY_TO_KIND[key]);
  }
  return map;
}

function boxFor(kind) {
  const shape = NODE_SHAPES[kind] || DEFAULT_SHAPE;
  return shape.shape === 'circle' ? { width: shape.diameter, height: shape.diameter } : { width: shape.width, height: shape.height };
}

// Same effective-footprint convention as laneLayout.js's effectiveExtent/
// layoutMetrics.js's effectiveNodeDim (ADR-030): widens/heightens a
// PRIMARY node's collision box to also reserve a docked satellite chip
// row. Ghosts are never passed a chipCount here (a ghost id is never a
// satellite's consumerId — chips dock to the underlying variable's real
// id, not a ghost instance) — see applyAutoGhostPolicy's own existingBoxes
// construction below, the one place this actually matters: without it, a
// fresh auto-ghost's own clear-position search only ever saw a chip-
// bearing consumer's BARE NODE_SHAPES box, so a ghost could land well
// within (or genuinely overlapping) that consumer's real, wider rendered
// footprint — caught by this ADR's own layout-baseline.md Phase 4 run
// showing UK Power regress to a real overlap before this fix landed.
function effectiveBoxFor(kind, id, chipCountByConsumerId) {
  const base = boxFor(kind);
  const chipCount = chipCountByConsumerId?.get(id) || 0;
  if (!chipCount) return { ...base, xInset: 0 };
  const chipRow = chipRowExtent(chipCount);
  const width = Math.max(base.width, chipRow.width);
  return { width, height: base.height + chipRow.height, xInset: (width - base.width) / 2 };
}

function boxesOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

// Minimum on-canvas clearance a fresh auto-ghost placement must keep from
// every existing box (ADR-030) — the original zero-margin test let a ghost
// land exactly touching (or, against a node grown taller than its NODE_
// SHAPES default, genuinely overlapping) a neighbour. Inflating the
// candidate box before the overlap test is equivalent to requiring this
// much clearance on every side, cheaper than reworking boxesOverlap itself.
const CLEAR_MARGIN = 24;

// Expanding-ring search offsets around an anchor point — ring 0 is the
// anchor itself, ring N adds the 8 points at distance N*STEP (the 4 axis
// directions plus 4 diagonals). Precomputed once at module load since it's
// the same fixed sequence for every call.
const SPIRAL_STEP = 50;
const SPIRAL_RINGS = 6;
const SPIRAL_OFFSETS = (() => {
  const offsets = [{ dx: 0, dy: 0 }];
  for (let r = 1; r <= SPIRAL_RINGS; r++) {
    const d = r * SPIRAL_STEP;
    offsets.push({ dx: 0, dy: -d }, { dx: d, dy: 0 }, { dx: 0, dy: d }, { dx: -d, dy: 0 });
    offsets.push({ dx: d, dy: -d }, { dx: d, dy: d }, { dx: -d, dy: d }, { dx: -d, dy: -d });
  }
  return offsets;
})();

// Finds the closest-to-`pos` point (by this fixed spiral search order, not
// true nearest-distance) whose box doesn't overlap any existing box — a
// first candidate placement (cluster centroid + a small fixed offset) very
// often lands on or near an already-occupied spot, since a
// densely-referenced variable's centroid is, by definition, in the middle
// of its own consumers. Searching outward in a ring (rather than a single
// fixed direction) keeps the placement close to the centroid that made it
// a good crossing-reducing spot in the first place — a straight-line
// "just push down" fallback tried during development moved placements far
// enough to give back roughly half of the crossing-count win for the same
// zero-overlap result (see ADR-028's "Findings"). `existingBoxes` accrues
// as candidates are placed within the same applyAutoGhostPolicy call, so
// two auto-ghosts created in the same pass never stack on each other
// either. Bounded (the fixed ring count above) rather than unbounded — a
// placement that still can't find daylight within that radius keeps the
// original anchor (accepting the overlap) rather than searching forever;
// a real limitation for a pathologically dense cluster, documented in
// ADR-028, not something a full 2D bin-packing search would be worth
// building for v1.
function findClearPosition(pos, kind, existingBoxes) {
  const { width, height } = boxFor(kind);
  for (const { dx, dy } of SPIRAL_OFFSETS) {
    const x = pos.x + dx;
    const y = pos.y + dy;
    const box = { x: x - CLEAR_MARGIN, y: y - CLEAR_MARGIN, width: width + CLEAR_MARGIN * 2, height: height + CLEAR_MARGIN * 2 };
    if (!existingBoxes.some(b => boxesOverlap(box, b))) return { x, y };
  }
  return pos;
}

// Every EQUATION reference to `variableId` (never a causal-link-only
// reference — same "doesn't count toward a structural decision" rule
// ADR-026's satellite classifier already applies, since a causal link with
// no backing equation reference carries no real dependency to shorten).
function equationConsumers(model, variableId, subModelIdOf) {
  return findVariableReferences(model, variableId)
    .filter(r => r.via === 'equation')
    .map(r => ({ id: r.id, subModelId: subModelIdOf.get(r.id) ?? null }));
}

// One candidate = one (variableId, consumer group) pair needing an extra
// placement near that group's centroid. `groupKey` is the group's
// sub-model id, or null for the ungrouped bucket — used as half of the
// dedup key in applyAutoGhostPolicy below.
//
// Policy (matches the ticket's own two triggers):
//   - "referenced from a different sub-model": ANY group other than the
//     variable's own home sub-model qualifies, unconditionally — even a
//     single remote consumer gets its own nearby ghost, since that's
//     exactly the long cross-lane edge Ticket 3 (ADR-027) documented as its
//     own honest miss.
//   - "referenced by 3+ equations": widens this further to also cover the
//     HOME group itself once the variable is a broadly-referenced local
//     hub (3+ total equation references) — the original "one arrow
//     snaking to every consumer" case ADR-015's own motivating example
//     describes, just without a sub-model boundary to cross. A non-dense
//     home group (1-2 local consumers) is left alone — the primary
//     instance already serves those fine.
//   - Stocks (ADR-043 value-only aliases) get the cross-sub-model rule
//     only: a stock's home lane already holds its own flows and readers
//     close by, and its alias exists to cut the long cross-lane lines
//     ADR-028 could not touch. `stockAliases: false` leaves stocks out
//     entirely, which is how layout-baseline.md's Phase 3-4 stay fixed
//     historical comparison points.
export function computeAutoGhostCandidates(model, { stockAliases = true } = {}) {
  const subModelIdOf = buildSubModelIndex(model);
  const candidates = [];
  for (const listKey of GHOSTABLE_LIST_KEYS) {
    if (listKey === 'stocks' && !stockAliases) continue;
    for (const v of model[listKey] || []) {
      if (!ghostableKind(model, v.id)) continue; // defensive; always true for this loop's own lists
      const homeSubModelId = subModelIdOf.get(v.id) ?? null;
      const consumers = equationConsumers(model, v.id, subModelIdOf);
      if (consumers.length === 0) continue;
      const dense = consumers.length >= DENSE_REFERENCE_THRESHOLD;

      const groups = new Map(); // subModelId(or null) -> consumerIds[]
      for (const c of consumers) {
        const list = groups.get(c.subModelId) || [];
        list.push(c.id);
        groups.set(c.subModelId, list);
      }

      for (const [groupSubModelId, consumerIds] of groups) {
        const isHome = groupSubModelId === homeSubModelId;
        if (isHome && (!dense || listKey === 'stocks')) continue; // ordinary case — primary instance already serves 1-2 local consumers (and a stock's whole home lane)
        candidates.push({ variableId: v.id, groupKey: groupSubModelId, consumerIds });
      }
    }
  }
  return candidates;
}

// Average of the given ids' positions in `positions` ({id: {x,y}}, the same
// shape as model.graph.nodes). Ids with no entry (not yet laid out) are
// skipped; returns null if none of them resolve, so the caller can defer
// this candidate rather than place it at a meaningless (0,0).
function centroid(ids, positions) {
  const pts = ids.map(id => positions[id]).filter(Boolean);
  if (pts.length === 0) return null;
  const x = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
  const y = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
  return { x, y };
}

let _autoGhostIdCounter = 0;
function uid() { return `autoghost_${Date.now()}_${_autoGhostIdCounter++}`; }

// Applies the policy once: computes candidates, skips any already recorded
// in `model.graph.autoGhostSeen` (so a ghost the user later deletes is
// never silently recreated — this is a one-time SUGGESTION per
// (variableId, group), not an enforced invariant re-applied every call),
// and returns `{ ghosts, autoGhostSeen }` for the caller to merge into
// `model.graph`. Returns null (a no-op signal, same convention
// applySatelliteDocking uses for "nothing to do") when every current
// candidate has already been seen or has no positioned consumer yet.
//
// `positions` is the position map to centroid from — callers pass whatever
// they just computed/merged (e.g. handleSDAwareLayout's fresh lane
// positions), not necessarily model.graph.nodes verbatim, so a variable's
// consumers that were JUST laid out this same call still get a sensible
// placement immediately rather than waiting one more re-layout.
//
// satelliteByConstantId (optional, ADR-030 — classifySatelliteConstants'
// own Map<constantId, consumerId>): used only to widen a CONSUMER's
// collision box to also reserve its docked chip row (effectiveBoxFor
// above) — omitting it reproduces the exact pre-ADR-030 behavior (a
// chip-bearing consumer's collision box is its bare NODE_SHAPES size),
// which is what capture-layout-baseline.mjs's own Phase 3 still does on
// purpose, to stay a fixed historical comparison point.
//
// options.stockAliases (default true) — see computeAutoGhostCandidates.
export function applyAutoGhostPolicy(model, positions, idGen, satelliteByConstantId, { stockAliases = true } = {}) {
  const candidates = computeAutoGhostCandidates(model, { stockAliases });
  const seen = new Set(model.graph?.autoGhostSeen || []);
  const kindIndex = buildKindIndex(model);
  let ghosts = model.graph?.ghosts || [];
  const newSeenKeys = [];

  const chipCountByConsumerId = new Map();
  if (satelliteByConstantId) {
    for (const consumerId of satelliteByConstantId.values()) {
      chipCountByConsumerId.set(consumerId, (chipCountByConsumerId.get(consumerId) || 0) + 1);
    }
  }

  // Collision boxes for every already-positioned primary, plus every
  // pre-existing ghost — accrues with each newly-placed auto-ghost within
  // this same loop (see findClearPosition's own comment) so two candidates
  // placed in the same call never stack on each other either.
  const existingBoxes = [];
  for (const [id, p] of Object.entries(positions)) {
    const kind = kindIndex.get(id);
    if (!kind) continue;
    const { width, height, xInset } = effectiveBoxFor(kind, id, chipCountByConsumerId);
    existingBoxes.push({ x: p.x - xInset, y: p.y, width, height });
  }
  for (const g of ghosts) {
    const kind = kindIndex.get(g.variableId);
    if (kind) existingBoxes.push({ x: g.x, y: g.y, ...boxFor(kind) });
  }

  for (const c of candidates) {
    const key = `${c.variableId}::${c.groupKey ?? 'null'}`;
    if (seen.has(key)) continue;
    const centroidPos = centroid(c.consumerIds, positions);
    if (!centroidPos) continue; // no positioned consumer yet — leave unseen, retry next call
    const anchor = { x: centroidPos.x + AUTO_GHOST_OFFSET, y: centroidPos.y + AUTO_GHOST_OFFSET };
    const kind = kindIndex.get(c.variableId);
    const pos = findClearPosition(anchor, kind, existingBoxes);
    ghosts = [...ghosts, { id: idGen ? idGen() : uid(), variableId: c.variableId, x: pos.x, y: pos.y }];
    existingBoxes.push({ ...pos, ...boxFor(kind) });
    newSeenKeys.push(key);
  }

  if (newSeenKeys.length === 0) return null;
  return { ghosts, autoGhostSeen: [...seen, ...newSeenKeys] };
}
