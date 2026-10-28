// Read-only, model-derived graph for the temporary Design dependency view.
// Derivation semantics belong to modelExplanation; this module only normalises
// its one-level trees into unique variables and typed, directed relationships.
import { buildDerivation, findVariable } from '../../engine/modelExplanation.js';
import { parseEquation } from '../../engine/equations.js';
import { inferPolarity, constantValuesByName } from '../../engine/polarityInference.js';

export function buildFocusedSubModelGraph(model, subModelId, expandedIds = [], index = buildFocusedInfluenceIndex(model)) {
  const subModel = (model.subModels || []).find(item => item.id === subModelId);
  if (!subModel) return null;
  const memberIds = new Set([model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions]
    .flatMap(list => list || []).filter(variable => (variable.subModelId ?? variable.sectorId) === subModelId).map(variable => variable.id));
  const expanded = new Set([...memberIds, ...expandedIds]);
  const edges = [...index.outgoing.values()].flat().filter(edge => expanded.has(edge.source) || expanded.has(edge.target));
  const visibleIds = new Set([...memberIds, ...edges.flatMap(edge => [edge.source, edge.target])]);
  return { targetId: subModel.headlineVariableId && memberIds.has(subModel.headlineVariableId) ? subModel.headlineVariableId : [...memberIds][0],
    label: `Sub-model · ${subModel.name}`, nodes: [...index.nodes.values()].filter(node => visibleIds.has(node.id))
      .map(node => ({ ...node, outsideSubModel: !memberIds.has(node.id) })),
    edges: markFeedbackEdges(edges), warnings: index.warnings.filter(warning => visibleIds.has(warning.variableId)) };
}

// Boundary view for a sub-model: the sub-model itself is a single node in the
// centre, upstream dependencies on the left, downstream influences on the right.
// Internal member-to-member edges are hidden so the diagram reads as a boundary.
export function buildSubModelBoundaryGraph(model, subModelId, index = buildFocusedInfluenceIndex(model)) {
  const subModel = (model.subModels || []).find(item => item.id === subModelId);
  if (!subModel) return null;
  const memberIds = new Set([model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions]
    .flatMap(list => list || []).filter(variable => (variable.subModelId ?? variable.sectorId) === subModelId).map(variable => variable.id));
  const upstreamEdges = [];
  const downstreamEdges = [];
  const visibleIds = new Set([subModelId]);
  for (const list of index.outgoing.values()) {
    for (const edge of list) {
      const sourceMember = memberIds.has(edge.source);
      const targetMember = memberIds.has(edge.target);
      if (!sourceMember && targetMember) {
        upstreamEdges.push(edge);
        visibleIds.add(edge.source);
      } else if (sourceMember && !targetMember) {
        downstreamEdges.push(edge);
        visibleIds.add(edge.target);
      }
    }
  }
  const nodes = [...index.nodes.values()]
    .filter(node => visibleIds.has(node.id))
    .map(node => ({ ...node, outsideSubModel: true, expandable: false }));
  nodes.push({ id: subModelId, kind: 'subModel', name: subModel.name, expandable: false });
  // Several members can read the same outside variable (or feed the same
  // one): that is one boundary relationship, not several edges with the
  // same id. It keeps a sign only when every member link agrees on it.
  const merged = new Map();
  function addBoundaryEdge(source, target, type, polarity) {
    const edge = relationshipEdge(source, target, type, polarity);
    const existing = merged.get(edge.id);
    if (!existing) merged.set(edge.id, { ...edge, memberLinks: 1 });
    else {
      existing.memberLinks++;
      if (existing.polarity !== edge.polarity) {
        delete existing.polarity;
        if (type !== 'inflow' && type !== 'outflow') delete existing.contributionSign;
      }
    }
  }
  for (const edge of upstreamEdges) addBoundaryEdge(edge.source, subModelId, edge.type, edge.polarity);
  for (const edge of downstreamEdges) addBoundaryEdge(subModelId, edge.target, edge.type, edge.polarity);
  const edges = [...merged.values()];
  return {
    targetId: subModelId,
    label: `Sub-model · ${subModel.name}`,
    direction: 'boundary',
    nodes,
    edges: markFeedbackEdges(edges),
    warnings: index.warnings.filter(warning => memberIds.has(warning.variableId)),
  };
}

// Name lookups and constant values for polarity, built once per model.
const polarityContexts = new WeakMap();
function polarityContext(model) {
  if (!polarityContexts.has(model)) {
    const variables = [model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions].flatMap(list => list || []);
    polarityContexts.set(model, { names: new Set(variables.map(v => v.name)), constants: constantValuesByName(model.constants) });
  }
  return polarityContexts.get(model);
}

// '+' or '-' when the target's own equation shows the sign of this input,
// otherwise null. An unknown sign is never guessed (ADR-034).
export function equationPolarity(model, targetId, sourceName) {
  const expression = findVariable(model, targetId)?.variable?.equation;
  if (typeof expression !== 'string' || !expression.trim()) return null;
  const { names, constants } = polarityContext(model);
  const parsed = parseEquation(expression, names);
  if (!parsed.ok) return null;
  const sign = inferPolarity(parsed.ast, sourceName, constants);
  return sign === '+' || sign === '-' ? sign : null;
}

function relationshipEdge(source, target, type, polarity = null) {
  const sign = type === 'inflow' ? 1 : type === 'outflow' ? -1 : polarity === '+' ? 1 : polarity === '-' ? -1 : null;
  return { id: JSON.stringify([source, target, type]), source, target, type,
    ...(polarity ? { polarity } : {}), ...(sign !== null ? { contributionSign: sign } : {}) };
}

export function buildFocusedDependencyGraph(model, targetId, expandedIds = []) {
  const target = buildDerivation(model, targetId, { maxDepth: 1 });
  if (!target) return null;

  const requested = new Set(expandedIds);
  const nodes = new Map();
  const edges = new Map();
  const visited = new Set();
  const pending = [targetId];
  const warnings = [];

  function addNode(node) {
    if (!node?.id) return;
    const existing = nodes.get(node.id);
    // A later depth-limited occurrence must not erase an expanded diagnostic.
    if (existing && !existing.truncated && node.truncated) return;
    nodes.set(node.id, {
      id: node.id, kind: node.kind, name: node.name,
      units: node.units, description: node.description,
      parseError: node.parseError || existing?.parseError || null,
      truncated: !!node.truncated,
      note: node.note || '',
      expandable: !node.parseError && (!!node.truncated ||
        !!(node.children?.length || node.inflows?.length || node.outflows?.length)),
    });
  }

  function addEdge(source, target, type, polarity = null) {
    if (!source?.id || !target?.id) return;
    addNode(source);
    addNode(target);
    const edge = relationshipEdge(source.id, target.id, type, polarity);
    if (!edges.has(edge.id)) edges.set(edge.id, edge);
  }

  while (pending.length) {
    const id = pending.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    const derivation = id === targetId ? target : buildDerivation(model, id, { maxDepth: 1 });
    if (!derivation) continue;
    addNode(derivation);
    if (derivation.parseError) warnings.push({ variableId: id, type: 'parse-error', message: derivation.parseError });
    for (const child of derivation.children || []) {
      if (child.missing || !child.id) {
        warnings.push({ variableId: id, type: 'missing-reference', message: child.name });
        continue;
      }
      if (derivation.kind === 'stock') addEdge(child, derivation, 'initial-condition');
      else addEdge(child, derivation, 'equation', equationPolarity(model, derivation.id, child.name));
    }
    for (const flow of derivation.inflows || []) addEdge(flow, derivation, 'inflow');
    for (const flow of derivation.outflows || []) addEdge(flow, derivation, 'outflow');
    // Only explicitly expanded nodes are traversed beyond the first level.
    // Iterating visible nodes makes expansion independent of caller order.
    for (const nodeId of nodes.keys()) {
      if (requested.has(nodeId) && !visited.has(nodeId) && !pending.includes(nodeId)) pending.push(nodeId);
    }
  }

  for (const node of nodes.values()) {
    if (node.truncated) warnings.push({
      variableId: node.id, type: 'truncated', message: node.note || 'Expansion stopped here.',
    });
  }

  return {
    targetId,
    nodes: [...nodes.values()],
    edges: markFeedbackEdges([...edges.values()]),
    warnings,
  };
}

// Invert the existing one-level dependency adapter once per model, rather than
// scanning equations again for each expanded node. Edges keep their original
// direction and relationship type: a flow contributes to a stock, not vice versa.
export function buildFocusedInfluenceIndex(model) {
  const nodes = new Map(), edges = new Map(), outgoing = new Map(), warnings = [];
  for (const variable of [model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions].flatMap(list => list || [])) {
    const graph = buildFocusedDependencyGraph(model, variable.id);
    if (!graph) continue;
    nodes.set(variable.id, graph.nodes.find(node => node.id === variable.id));
    for (const edge of graph.edges) edges.set(edge.id, edge);
    for (const warning of graph.warnings.filter(warning => warning.type !== 'truncated')) {
      warnings.push({ ...warning, message: `${variable.name}: ${warning.message} Influences may be incomplete.` });
    }
  }
  // Plumbing is still known when a stock's initial equation cannot be parsed.
  // Keep those direct contributions without inferring a stock -> flow edge.
  for (const flow of model.flows || []) {
    for (const [stockId, type] of [[flow.destStockId, 'inflow'], [flow.sourceStockId, 'outflow']]) {
      if (!nodes.has(flow.id) || nodes.get(stockId)?.kind !== 'stock') continue;
      const edge = relationshipEdge(flow.id, stockId, type);
      edges.set(edge.id, edge);
    }
  }
  for (const edge of edges.values()) {
    if (!outgoing.has(edge.source)) outgoing.set(edge.source, []);
    outgoing.get(edge.source).push(edge);
  }
  return { nodes, outgoing, warnings };
}

export function buildFocusedInfluenceGraph(index, targetId, expandedIds = []) {
  if (!index.nodes.has(targetId)) return null;
  const requested = new Set(expandedIds);
  const nodes = new Map(), edges = new Map(), visited = new Set(), pending = [targetId];
  const addNode = id => {
    const node = index.nodes.get(id);
    if (node) nodes.set(id, { ...node, expandable: !!index.outgoing.get(id)?.length });
  };
  addNode(targetId);
  while (pending.length) {
    const id = pending.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    for (const edge of index.outgoing.get(id) || []) {
      if (!index.nodes.has(edge.target)) continue;
      addNode(edge.target);
      edges.set(edge.id, edge);
    }
    for (const nodeId of nodes.keys()) {
      if (requested.has(nodeId) && !visited.has(nodeId) && !pending.includes(nodeId)) pending.push(nodeId);
    }
  }
  return { targetId, direction: 'influences', nodes: [...nodes.values()],
    edges: markFeedbackEdges([...edges.values()]), warnings: index.warnings };
}

function markFeedbackEdges(edges) {
  // Mark edges participating in directed feedback cycles, without recursively
  // expanding cycles or introducing duplicate visual instances.
  const adjacency = new Map();
  for (const edge of edges.values()) {
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, []);
    adjacency.get(edge.source).push(edge.target);
  }
  function reaches(start, goal) {
    const seen = new Set();
    const queue = [start];
    while (queue.length) {
      const id = queue.shift();
      if (id === goal) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const next of adjacency.get(id) || []) queue.push(next);
    }
    return false;
  }
  const resultEdges = [...edges.values()].map(edge => ({
    ...edge, cycle: reaches(edge.target, edge.source),
  }));
  return resultEdges;
}
