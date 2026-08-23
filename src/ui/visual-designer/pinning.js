// Node pinning — Ticket 2 of the Loop Canvas Layout series (see
// docs/decisions/ADR-026-satellite-constants-and-pinning.md). Pure module,
// no React/DOM dependency, same convention as ghosts.js/autoLayout.js.
//
// Schema: model.graph.pinnedIds — a plain string[] of variable ids, a new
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

export function isPinned(model, id) {
  return (model.graph?.pinnedIds || []).includes(id);
}

// Returns a new pinnedIds array with every id in `ids` present exactly
// once (idempotent — pinning an already-pinned node is a no-op change).
export function pinIds(model, ids) {
  const existing = new Set(model.graph?.pinnedIds || []);
  for (const id of ids) existing.add(id);
  return [...existing];
}

// Returns a new pinnedIds array with every id in `ids` removed.
export function unpinIds(model, ids) {
  const toRemove = new Set(ids);
  return (model.graph?.pinnedIds || []).filter(id => !toRemove.has(id));
}
