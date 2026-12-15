// Pure layout-hub analysis: which variables sit in the most structural
// relationships, and which of those could benefit from a manual ghost
// placement. No React/DOM dependency, no model writes.
//
// Edges are structural dependencies: equation references (including per-
// element overrides and a table function's input variable) plus the
// stock/flow pipes. Drawn causal links are added too, but only when the same
// ordered pair is not already a structural edge, so an auto-synced causal
// link never double-counts its equation dependency. Neighbours are distinct
// variables (either direction), and cross-sub-model neighbours only count
// when both ends belong to different named sub-models - the same convention
// as layoutMetrics.js and focus views. The result depends on structure only,
// never on node positions, so dragging a node cannot change it.

import { getReferencedVariables, parseEquation } from '../../engine/equations.js';
import { ghostableKind } from './ghosts.js';

export const DEFAULT_LAYOUT_HUB_LIMIT = 5;

const LISTS = [
  ['stocks', 'stock'],
  ['flows', 'flow'],
  ['auxiliaries', 'auxiliary'],
  ['constants', 'constant'],
  ['tableFunctions', 'tableFunction'],
];
const EQUATION_FIELD = { stock: 'initialEquation', flow: 'equation', auxiliary: 'equation' };

const subModelOf = variable => variable?.subModelId ?? variable?.sectorId ?? null;

function equationTexts(variable, kind) {
  const field = EQUATION_FIELD[kind];
  if (!field) return [];
  return [variable[field], ...Object.values(variable.exceptEquations || {})]
    .filter(text => typeof text === 'string' && text.trim());
}

export function findLayoutHubs(model, { limit = DEFAULT_LAYOUT_HUB_LIMIT } = {}) {
  if (!model || !Number.isFinite(limit) || limit <= 0) return [];
  const max = Math.floor(limit);
  const variables = [];
  const byId = new Map();
  const byName = new Map();
  for (const [listKey, kind] of LISTS) {
    for (const variable of model[listKey] || []) {
      if (!variable?.id) continue;
      const entry = { ...variable, kind };
      variables.push(entry);
      byId.set(entry.id, entry);
      if (entry.name && !byName.has(entry.name)) byName.set(entry.name, entry.id);
    }
  }
  if (variables.length === 0) return [];

  const names = new Set(byName.keys());
  const neighbours = new Map(variables.map(v => [v.id, new Set()]));
  const readers = new Map(variables.map(v => [v.id, new Set()]));
  const structuralPairs = new Set();
  const connect = (sourceId, targetId) => {
    if (!byId.has(sourceId) || !byId.has(targetId) || sourceId === targetId) return false;
    neighbours.get(sourceId).add(targetId);
    neighbours.get(targetId).add(sourceId);
    return true;
  };
  const addReaderEdge = (sourceId, targetId) => {
    if (!connect(sourceId, targetId)) return false;
    readers.get(sourceId).add(targetId);
    return true;
  };

  // Equation dependencies: source (referenced variable) -> target (the
  // formula that reads it).
  for (const variable of variables) {
    for (const text of equationTexts(variable, variable.kind)) {
      const parsed = parseEquation(text, names);
      if (!parsed.ok) continue; // invalid equations are the validator's job
      for (const name of getReferencedVariables(parsed.ast)) {
        const sourceId = byName.get(name);
        if (!sourceId) continue;
        const targetId = variable.id;
        if (sourceId === targetId) continue;
        structuralPairs.add(`${sourceId}\u0000${targetId}`);
        addReaderEdge(sourceId, targetId);
      }
    }
  }
  // A table function wired to an input variable depends on that input.
  for (const tf of model.tableFunctions || []) {
    const sourceId = tf?.inputVariableId;
    if (!tf?.id || !sourceId || sourceId === tf.id) continue;
    if (!byId.has(sourceId) || !byId.has(tf.id)) continue;
    structuralPairs.add(`${sourceId}\u0000${tf.id}`);
    addReaderEdge(sourceId, tf.id);
  }
  // Stock/flow plumbing. Direction is irrelevant for neighbour counts, but
  // keeping flow -> destination stock as a reader edge matches the intuitive
  // "what depends on this" direction for flows too (ghostable kinds are only
  // auxiliary/constant/tableFunction, so this does not affect ghost advice).
  for (const flow of model.flows || []) {
    if (!flow?.id || !byId.has(flow.id)) continue;
    if (flow.sourceStockId && byId.has(flow.sourceStockId) && flow.sourceStockId !== flow.id) {
      connect(flow.sourceStockId, flow.id);
    }
    if (flow.destStockId && byId.has(flow.destStockId) && flow.destStockId !== flow.id) {
      connect(flow.id, flow.destStockId);
    }
  }
  // Drawn causal links that are not already the same structural dependency.
  for (const link of model.causalLinks || []) {
    if (!link?.fromId || !link?.toId || !byId.has(link.fromId) || !byId.has(link.toId)) continue;
    if (link.fromId === link.toId) continue;
    if (structuralPairs.has(`${link.fromId}\u0000${link.toId}`)) continue;
    addReaderEdge(link.fromId, link.toId);
  }

  const crosses = (aId, bId) => {
    const a = subModelOf(byId.get(aId));
    const b = subModelOf(byId.get(bId));
    return !!a && !!b && a !== b;
  };

  const hubs = [];
  for (const variable of variables) {
    const neighbourIds = [...neighbours.get(variable.id)];
    if (neighbourIds.length === 0) continue;
    const crossNeighbours = neighbourIds.filter(id => crosses(variable.id, id));
    const crossReaders = [...readers.get(variable.id)].filter(id => crosses(variable.id, id));
    const ghostKind = ghostableKind(model, variable.id);
    hubs.push({
      id: variable.id,
      name: variable.name || variable.id,
      kind: variable.kind,
      subModelId: subModelOf(variable),
      neighbourCount: neighbourIds.length,
      crossSubModelCount: crossNeighbours.length,
      crossSubModelReaderCount: crossReaders.length,
      crossSubModelReaders: crossReaders,
      score: neighbourIds.length + crossNeighbours.length,
      ghostableKind: ghostKind,
      canGhost: !!ghostKind && crossReaders.length > 0,
    });
  }

  hubs.sort((a, b) =>
    b.score - a.score
    || b.crossSubModelCount - a.crossSubModelCount
    || b.neighbourCount - a.neighbourCount
    || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
    || a.id.localeCompare(b.id));
  return hubs.slice(0, max);
}
