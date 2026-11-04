// Ghost/shadow variables — the same underlying auxiliary/constant/table
// function can appear as more than one node on the canvas so a
// widely-referenced variable doesn't need one causal-link arrow snaking
// across the whole diagram to every consumer. Pure module, no React/DOM
// dependency, same pattern as alignmentGuides.js/autoLayout.js/edgeGeometry.js.
// See docs/decisions/ADR-015-ghost-shadow-variables.md.
//
// Data model (additive — model.graph.nodes keeps meaning "primary
// placement" exactly as before):
//   model.graph = {
//     nodes:  { [variableId]: { x, y } },   // unchanged
//     ghosts: [ { id, variableId, x, y } ], // NEW — extra placements only
//   };
//
// Ghost entries never store name/equation/value — a ghost's `kind` and row
// data are always derived by looking up `variableId` in
// model.stocks/auxiliaries/constants/tableFunctions at render time.
//
// A legacy ghost of a STOCK is a value-only alias (ADR-043): it shows the stock's
// name and value and takes causal links, but pipe edges always stay on the
// primary stock (see primaryInstancesOnly below).

import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';

// ── Node id namespacing ─────────────────────────────────────────────────
// A ghost's React Flow node id is derived from its graph.ghosts entry id
// with this prefix, so it can never collide with a real variable id (real
// ids come from VisualDesigner's own uid(prefix) helper and never contain
// a colon).
export const GHOST_ID_PREFIX = 'ghost:';

export function isGhostNodeId(id) {
  return typeof id === 'string' && id.startsWith(GHOST_ID_PREFIX);
}

export function toGhostNodeId(ghostEntryId) {
  return `${GHOST_ID_PREFIX}${ghostEntryId}`;
}

// Inverse of toGhostNodeId. Passes non-ghost ids through unchanged (mirrors
// resolveVariableId's pass-through behavior for any other id shape).
export function ghostEntryIdFromNodeId(nodeId) {
  return isGhostNodeId(nodeId) ? nodeId.slice(GHOST_ID_PREFIX.length) : nodeId;
}

// Ghost React-Flow-node id -> underlying variableId. Any other id (a
// primary node id, or anything else) passes through unchanged. Defensive:
// a ghost node id whose entry no longer exists in model.graph.ghosts (e.g.
// stale React state a beat behind a delete) falls back to returning the
// node id itself rather than throwing.
export function resolveVariableId(nodeId, model) {
  if (!isGhostNodeId(nodeId)) return nodeId;
  const entryId = ghostEntryIdFromNodeId(nodeId);
  const entry = (model.graph?.ghosts || []).find(g => g.id === entryId);
  return entry ? entry.variableId : nodeId;
}

const GHOSTABLE_LIST_KEY = { stock: 'stocks', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

// Creation eligibility. Legacy stock aliases still render below, but new
// ghosts are limited to auxiliaries, constants and table functions.
export function ghostableKind(model, variableId) {
  if ((model.auxiliaries || []).some(a => a.id === variableId)) return 'auxiliary';
  if ((model.constants || []).some(c => c.id === variableId)) return 'constant';
  if ((model.tableFunctions || []).some(tf => tf.id === variableId)) return 'tableFunction';
  return null;
}

// Where a variable's ghosts are, in words. One row per extra placement of
// `variableId` (never the primary): the canvas node id to centre on, plus the
// nearest other node by canvas distance so "ghost 2" can be told apart as
// "next to Heat pump sales". Pure; reads only model.graph.
export function describeGhostsOf(model, variableId) {
  const entries = (model.graph?.ghosts || []).filter(g => g.variableId === variableId);
  if (!entries.length) return [];
  const names = new Map();
  for (const key of ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']) {
    for (const v of model[key] || []) names.set(v.id, v.name || v.id);
  }
  const others = [];
  for (const [id, pos] of Object.entries(model.graph?.nodes || {})) {
    if (id !== variableId && pos && names.has(id)) others.push({ name: names.get(id), x: pos.x, y: pos.y });
  }
  for (const g of model.graph?.ghosts || []) {
    if (g.variableId !== variableId && names.has(g.variableId)) others.push({ name: names.get(g.variableId), x: g.x, y: g.y });
  }
  return entries.map((g, i) => {
    let near = null;
    let best = Infinity;
    for (const o of others) {
      const dist = (o.x - g.x) ** 2 + (o.y - g.y) ** 2;
      if (dist < best) { best = dist; near = o.name; }
    }
    return { entryId: g.id, nodeId: toGhostNodeId(g.id), index: i + 1, near };
  });
}

// Read-only compatibility diagnostic: never migrate or remove old entries.
export function legacyGhosts(model) {
  const kinds = new Map([
    ...(model.stocks || []).map(v => [v.id, { kind: 'stock', name: v.name }]),
    ...(model.flows || []).map(v => [v.id, { kind: 'flow', name: v.name }]),
  ]);
  return (model.graph?.ghosts || []).filter(g => kinds.has(g.variableId))
    .map(g => ({ ...g, ...kinds.get(g.variableId) }));
}

// Builds the extra React Flow nodes for every model.graph.ghosts entry.
// Skips (never crashes on) any entry whose variableId doesn't resolve to a
// real row in an ghostable list — defensive guard for a hand-edited/
// imported model with a dangling ghost.
//
// collapsedSubModelIds (optional, a Set<subModelId>, same set
// buildCollapsedContainerMap derives) hides a ghost whose underlying
// variable is a member of a COLLAPSED sub-model — the same `hidden: true`
// treatment primary members get in buildGraphFromModel, so a collapsed
// container never leaves an orphan ghost floating on the bare canvas.
// Omitting it (the zero-collapse default) reproduces the exact pre-collapse
// behavior.
export function buildGhostNodes(model, { collapsedSubModelIds = null } = {}) {
  const ghosts = model.graph?.ghosts || [];
  const nodes = [];
  for (const entry of ghosts) {
    // Keep the existing stock-alias rendering for imported/legacy models.
    // Flow ghosts were never rendered; their stored entries remain untouched.
    const kind = (model.stocks || []).some(s => s.id === entry.variableId)
      ? 'stock' : ghostableKind(model, entry.variableId);
    if (!kind) continue;
    const listKey = GHOSTABLE_LIST_KEY[kind];
    const row = (model[listKey] || []).find(x => x.id === entry.variableId);
    if (!row) continue;
    const hidden = collapsedSubModelIds && row.subModelId && collapsedSubModelIds.has(row.subModelId);
    nodes.push({
      id: toGhostNodeId(entry.id),
      type: kind,
      position: { x: entry.x, y: entry.y },
      data: { ...row, isGhost: true, valueOnly: kind === 'stock', variableId: entry.variableId, ghostEntryId: entry.id },
      ...(hidden ? { hidden: true } : {}),
    });
  }
  return nodes;
}

let _ghostIdCounter = 0;
function uid(prefix) { return `${prefix}_${Date.now()}_${_ghostIdCounter++}`; }

// Returns the updated model.graph.ghosts array with a new entry appended.
// Ineligible sources leave the existing array untouched, including legacy entries.
// idGen is optional (defaults to this file's own uid-style helper, same
// convention as VisualDesigner.jsx's uid(prefix)) so callers can inject a
// deterministic id generator in tests.
export function addGhostEntry(model, variableId, pos, idGen) {
  if (!ghostableKind(model, variableId)) return model.graph?.ghosts || [];
  const id = idGen ? idGen() : uid('ghost');
  return [...(model.graph?.ghosts || []), { id, variableId, x: pos.x, y: pos.y }];
}

// Returns model.graph.ghosts with the one matching entry removed. No-op
// (returns the array unchanged in content) if not found.
export function removeGhostEntry(model, ghostEntryId) {
  return (model.graph?.ghosts || []).filter(g => g.id !== ghostEntryId);
}

// Returns model.graph.ghosts with every entry referencing variableId
// removed — used when the primary variable itself is deleted, so no ghost
// is ever left pointing at a variable that no longer exists.
export function cascadeDeleteGhostsForVariable(model, variableId) {
  return (model.graph?.ghosts || []).filter(g => g.variableId !== variableId);
}

// Returns model.graph.ghosts with the one matching entry's position updated.
export function setGhostPosition(model, ghostEntryId, pos) {
  return (model.graph?.ghosts || []).map(g => (g.id === ghostEntryId ? { ...g, x: pos.x, y: pos.y } : g));
}

// Same center-point calculation pattern as alignmentGuides.js/
// SelectionToolbar.jsx's nodeBounds — live measured size wins, falling back
// to the NODE_SHAPES table.
function nodeCenter(node) {
  const def = NODE_SHAPES[node.type] || DEFAULT_SHAPE;
  const width = node.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width);
  const height = node.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height);
  return { cx: node.position.x + width / 2, cy: node.position.y + height / 2 };
}

// Sub-model collapse — Map<variableId, containerNodeId> for every variable
// currently belonging to a COLLAPSED sub-model (see
// docs/decisions/ADR-024-sub-models.md). Pure function of the model alone
// (membership + collapsed flag), not of live canvas state — unlike ghost
// resolution, there's no ambiguity to resolve here, just a lookup, so this
// doesn't need the live `nodes` array the way buildInstancesByVariableId
// below does.
const SUBMODEL_MEMBER_LIST_KEYS = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];
export function buildCollapsedContainerMap(model) {
  const map = new Map();
  const layout = model.graph?.subModelLayout || {};
  const collapsedIds = new Set((model.subModels || []).filter(sm => layout[sm.id]?.collapsed).map(sm => sm.id));
  if (collapsedIds.size === 0) return map;
  for (const key of SUBMODEL_MEMBER_LIST_KEYS) {
    for (const v of (model[key] || [])) {
      if (v.subModelId && collapsedIds.has(v.subModelId)) map.set(v.id, `subModel:${v.subModelId}`);
    }
  }
  return map;
}

// From a live array of React Flow nodes (primary + ghost, as currently held
// in component state — NOT model.graph, which is only as fresh as the last
// drag-stop), builds Map<variableId, Array<{nodeId, cx, cy}>> of every
// physical placement's center point. Annotations and sub-model containers
// carry no variableId and are skipped for their OWN entry.
//
// containerIdByVariableId (optional, from buildCollapsedContainerMap above)
// redirects a variable currently inside a COLLAPSED sub-model to its
// container's center/id instead of its own (now-hidden) position — the same
// "which physical node does this edge visually terminate at" resolution
// ADR-015 built for ghosts, extended with one more case (ADR-024). Omitting
// it (or passing a model with no collapsed sub-models) reproduces the exact
// pre-ADR-024 behavior — the same zero-ghost/zero-collapse invariant
// ADR-015 required of the original function.
export function buildInstancesByVariableId(nodes, model, containerIdByVariableId) {
  const nodeById = containerIdByVariableId && containerIdByVariableId.size > 0 ? new Map(nodes.map(n => [n.id, n])) : null;
  const map = new Map();
  for (const node of nodes) {
    if (node.type === 'annotation' || node.type === 'subModel') continue;
    const variableId = resolveVariableId(node.id, model);
    let nodeId = node.id;
    let centerSource = node;
    const containerNodeId = nodeById && containerIdByVariableId.get(variableId);
    if (containerNodeId && nodeById.has(containerNodeId)) {
      nodeId = containerNodeId;
      centerSource = nodeById.get(containerNodeId);
    }
    const { cx, cy } = nodeCenter(centerSource);
    const list = map.get(variableId) || [];
    list.push({ nodeId, cx, cy });
    map.set(variableId, list);
  }
  return map;
}

// The same map with every ghost placement removed, so each variable keeps
// only its primary instance (or its collapsed container). Pipe edges
// resolve through this one: a value-only stock alias (ADR-043) never takes
// a pipe, so inflows and outflows always attach to the real stock.
export function primaryInstancesOnly(instancesByVariableId) {
  const map = new Map();
  for (const [variableId, list] of instancesByVariableId) {
    const primaries = list.filter(inst => !isGhostNodeId(inst.nodeId));
    if (primaries.length > 0) map.set(variableId, primaries);
  }
  return map;
}

// Given the two ends of a causal-link relationship, returns
// { sourceNodeId, targetNodeId }: the nearest cross-pair of physical
// instances by Euclidean distance between their centers. Critical
// invariant: when neither side has any ghost (only the primary instance
// exists for each), this returns exactly
// { sourceNodeId: fromVariableId, targetNodeId: toVariableId } — i.e. every
// zero-ghost model resolves identically to how edges render today. Ties are
// broken deterministically (prefer the primary instance, then array order)
// so rendering doesn't flicker between re-renders.
export function resolveNearestInstancePair(fromVariableId, toVariableId, instancesByVariableId) {
  const sources = instancesByVariableId.get(fromVariableId) || [{ nodeId: fromVariableId, cx: 0, cy: 0 }];
  const targets = instancesByVariableId.get(toVariableId) || [{ nodeId: toVariableId, cx: 0, cy: 0 }];

  if (sources.length === 1 && targets.length === 1) {
    return { sourceNodeId: sources[0].nodeId, targetNodeId: targets[0].nodeId };
  }

  let best = null;
  for (let si = 0; si < sources.length; si++) {
    for (let ti = 0; ti < targets.length; ti++) {
      const s = sources[si];
      const tg = targets[ti];
      const dist = Math.hypot(s.cx - tg.cx, s.cy - tg.cy);
      // Lower is better: 0 if both ends are the primary instance, up to 2.
      const primaryScore = (s.nodeId === fromVariableId ? 0 : 1) + (tg.nodeId === toVariableId ? 0 : 1);
      const better = !best
        || dist < best.dist
        || (dist === best.dist && primaryScore < best.primaryScore)
        || (dist === best.dist && primaryScore === best.primaryScore && (si < best.si || (si === best.si && ti < best.ti)));
      if (better) best = { dist, primaryScore, si, ti, sourceNodeId: s.nodeId, targetNodeId: tg.nodeId };
    }
  }
  return { sourceNodeId: best.sourceNodeId, targetNodeId: best.targetNodeId };
}
