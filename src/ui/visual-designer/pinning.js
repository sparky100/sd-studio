// Node pinning — Ticket 2 of the Loop Canvas Layout series (see
// docs/decisions/ADR-026-satellite-constants-and-pinning.md). Pure module,
// no React/DOM dependency, same convention as ghosts.js/autoLayout.js.
//
// Schema: model.graph.pinnedIds — a plain string[] of primary variable ids
// and ghost instance node ids (ghost:<entry id>), a
// sibling to graph.ghosts/graph.subModelLayout, NOT a field mixed into
// graph.nodes[id] (which every existing reader — computeAutoLayout's
// merge-back, alignmentGuides, the whole canvas rebuild path — already
// treats as a bare {x,y}; folding a `pinned` flag into that same map risks
// something spreading/overwriting it by accident). Additive and ignorable
// by older app code that's never heard of it, same as every other
// graph.* addition this app has made (ADR-015's ghosts, ADR-024's
// subModelLayout).
//
// No per-node UI reads this map directly for rendering — VisualDesigner.jsx
// only ever calls isPinned() to decide auto-layout eligibility and the
// context-menu's Pin/Unpin label, so there's no separate "pinned" node
// type/visual to keep in sync elsewhere.

// The Full diagram and the Stocks & flows diagram have separate layouts
// (graph.nodes / graph.structureNodes), so they keep separate pins too:
// graph.pinnedIds for the Full diagram, graph.structurePinnedIds for a
// stock or flow placed by hand in Stocks & flows. A stock dragged in one
// view no longer holds still when the other view is tidied.
export const PINS_KEY = 'pinnedIds';
export const STRUCTURE_PINS_KEY = 'structurePinnedIds';
export function pinsKeyFor(nodeType, structureView) {
  return structureView && (nodeType === 'stock' || nodeType === 'flow') ? STRUCTURE_PINS_KEY : PINS_KEY;
}

export function isPinned(model, id, key = PINS_KEY) {
  return (model.graph?.[key] || []).includes(id);
}

// Returns a new pin array with every id in `ids` present exactly
// once (idempotent — pinning an already-pinned node is a no-op change).
export function pinIds(model, ids, key = PINS_KEY) {
  const existing = new Set(model.graph?.[key] || []);
  for (const id of ids) existing.add(id);
  return [...existing];
}

// Returns a new pin array with every id in `ids` removed.
export function unpinIds(model, ids, key = PINS_KEY) {
  const toRemove = new Set(ids);
  return (model.graph?.[key] || []).filter(id => !toRemove.has(id));
}

// Ids of every variable in one sub-model, for the sub-model menu's "Pin all".
// The Stocks & flows view only has stocks and flows, so only those count
// there, and they pin under the structure key the same way pinsKeyFor does.
export function subModelVariableIds(model, subModelId, { structureView = false } = {}) {
  const keys = structureView ? ['stocks', 'flows'] : ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];
  return keys.flatMap(key => (model[key] || []).filter(v => (v.subModelId || null) === subModelId).map(v => v.id));
}
