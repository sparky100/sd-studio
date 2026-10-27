// Read-only, model-derived graph for the temporary Design dependency view.
// Derivation semantics belong to modelExplanation; this module only normalises
// its one-level trees into unique variables and typed, directed relationships.
import { buildDerivation } from '../../engine/modelExplanation.js';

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

  function addEdge(source, target, type) {
    if (!source?.id || !target?.id) return;
    addNode(source);
    addNode(target);
    const key = JSON.stringify([source.id, target.id, type]);
    if (!edges.has(key)) edges.set(key, {
      id: key, source: source.id, target: target.id, type,
      ...(type === 'inflow' ? { contributionSign: 1 } :
        type === 'outflow' ? { contributionSign: -1 } : {}),
    });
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
      addEdge(child, derivation, derivation.kind === 'stock' ? 'initial-condition' : 'equation');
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
  return {
    targetId,
    nodes: [...nodes.values()],
    edges: resultEdges,
    warnings,
  };
}
