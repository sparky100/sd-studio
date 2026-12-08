// Read-only, model-derived graph for the temporary Design dependency view.
// Derivation semantics belong to modelExplanation; this module only normalises
// its one-level trees into unique variables and typed, directed relationships.
import { buildDerivation, findVariable } from '../../engine/modelExplanation.js';
import { parseEquation } from '../../engine/equations.js';
import { inferPolarity, modelPolarityContext } from '../../engine/polarityInference.js';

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
    polarityContexts.set(model, { names: new Set(variables.map(v => v.name)), constants: modelPolarityContext(model) });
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

// Each expanded variable shows at most EXPANSION_CAP inputs (or outputs) at a
// time; the rest sit behind a "Show N more" node. A hub with hundreds of
// inputs therefore opens as a readable fan, not a neighbourhood.
export const EXPANSION_CAP = 8;

// Visible subset of `items` (by name, when over the limit) and the count held back.
function capped(items, limit, nameOf) {
  if (items.length <= limit) return { visible: items, hidden: 0 };
  const visible = [...items].sort((a, b) => compareName(nameOf(a), nameOf(b))).slice(0, limit);
  return { visible, hidden: items.length - limit };
}
const compareName = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });

export function buildFocusedDependencyGraph(model, targetId, expandedIds = [], { shown = {}, cap = EXPANSION_CAP } = {}) {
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

  // A "Show N more" node stands for variables held back by the cap. It sits
  // beside its anchor on the same side as the relationship it would add.
  function addMoreNode(anchorId, count, side) {
    const moreId = `more:${anchorId}`;
    nodes.set(moreId, { id: moreId, kind: 'more', name: `Show ${Math.min(cap, count)} more`,
      hidden: count, anchorId, expandable: false, truncated: false, note: '', parseError: null });
    const edge = side === 'into' ? relationshipEdge(moreId, anchorId, 'more') : relationshipEdge(anchorId, moreId, 'more');
    if (!edges.has(edge.id)) edges.set(edge.id, edge);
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
    const inputs = [];
    for (const child of derivation.children || []) {
      if (child.missing || !child.id) {
        warnings.push({ variableId: id, type: 'missing-reference', message: child.name });
        continue;
      }
      inputs.push(derivation.kind === 'stock'
        ? { source: child, type: 'initial-condition', polarity: null }
        : { source: child, type: 'equation', polarity: equationPolarity(model, derivation.id, child.name) });
    }
    for (const flow of derivation.inflows || []) inputs.push({ source: flow, type: 'inflow', polarity: null });
    for (const flow of derivation.outflows || []) inputs.push({ source: flow, type: 'outflow', polarity: null });
    const { visible, hidden } = capped(inputs, shown[id] ?? cap, input => input.source.name);
    for (const input of visible) addEdge(input.source, derivation, input.type, input.polarity);
    if (hidden) addMoreNode(id, hidden, 'into');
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
    // The index is the complete reverse map, so it is never capped.
    const graph = buildFocusedDependencyGraph(model, variable.id, [], { cap: Infinity });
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

export function buildFocusedInfluenceGraph(index, targetId, expandedIds = [], { shown = {}, cap = EXPANSION_CAP } = {}) {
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
    const outgoing = (index.outgoing.get(id) || []).filter(edge => index.nodes.has(edge.target));
    const { visible, hidden } = capped(outgoing, shown[id] ?? cap, edge => index.nodes.get(edge.target)?.name ?? edge.target);
    for (const edge of visible) {
      addNode(edge.target);
      edges.set(edge.id, edge);
    }
    if (hidden) {
      const moreId = `more:${id}`;
      nodes.set(moreId, { id: moreId, kind: 'more', name: `Show ${Math.min(cap, hidden)} more`,
        hidden, anchorId: id, expandable: false, truncated: false, note: '', parseError: null });
      const edge = relationshipEdge(id, moreId, 'more');
      edges.set(edge.id, edge);
    }
    for (const nodeId of nodes.keys()) {
      if (requested.has(nodeId) && !visited.has(nodeId) && !pending.includes(nodeId)) pending.push(nodeId);
    }
  }
  return { targetId, direction: 'influences', nodes: [...nodes.values()],
    edges: markFeedbackEdges([...edges.values()]), warnings: index.warnings };
}

// Both directions in one graph: what the target depends on and what it
// influences. The two one-direction builders stay the source of truth; this
// only unions their nodes and edges. A variable reachable both ways is one
// node tagged `focusSide: 'both'`, so the layout can put it in a row below
// rather than arbitrarily choosing a side.
//
// "Show N more" nodes are direction-specific (both sides can cap the same
// anchor), so the influence-side ones are renamed `more-out:` and carry
// `moreDirection` for the view's count map.
export function buildFocusedBothGraph(model, targetId, expandedIds = [], { shownIn = {}, shownOut = {}, cap = EXPANSION_CAP, index = null } = {}) {
  const up = buildFocusedDependencyGraph(model, targetId, expandedIds, { shown: shownIn, cap });
  const infIndex = index || buildFocusedInfluenceIndex(model);
  const down = buildFocusedInfluenceGraph(infIndex, targetId, expandedIds, { shown: shownOut, cap });
  if (!up && !down) return null;
  const remapDown = id => (typeof id === 'string' && id.startsWith('more:') ? `more-out:${id.slice(5)}` : id);
  const upNodes = (up?.nodes || []).map(node => ({
    ...node,
    focusSide: node.id === targetId ? 'target' : 'upstream',
    ...(node.kind === 'more' ? { moreDirection: 'in' } : {}),
  }));
  const downNodes = (down?.nodes || []).map(node => ({
    ...node,
    id: remapDown(node.id),
    focusSide: node.id === targetId ? 'target' : 'downstream',
    ...(node.kind === 'more' ? { moreDirection: 'out' } : {}),
  }));
  const nodes = new Map();
  for (const node of upNodes) nodes.set(node.id, node);
  for (const node of downNodes) {
    const existing = nodes.get(node.id);
    if (!existing) { nodes.set(node.id, node); continue; }
    nodes.set(node.id, {
      ...existing,
      ...node,
      focusSide: existing.id === targetId ? 'target' : 'both',
      expandable: existing.expandable || node.expandable,
      hidden: existing.hidden ?? node.hidden,
      anchorId: existing.anchorId ?? node.anchorId,
      moreDirection: existing.moreDirection ?? node.moreDirection,
    });
  }
  const edges = new Map();
  for (const edge of up?.edges || []) if (!edges.has(edge.id)) edges.set(edge.id, edge);
  for (const edge of down?.edges || []) {
    const source = remapDown(edge.source);
    const target = remapDown(edge.target);
    const id = JSON.stringify([source, target, edge.type]);
    if (!edges.has(id)) edges.set(id, { ...edge, id, source, target });
  }
  const seen = new Set();
  const warnings = [...(up?.warnings || []), ...(down?.warnings || [])].filter(warning => {
    const key = `${warning.type}|${warning.variableId || ''}|${warning.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    targetId,
    direction: 'both',
    nodes: [...nodes.values()],
    edges: markFeedbackEdges([...edges.values()]),
    warnings,
  };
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
