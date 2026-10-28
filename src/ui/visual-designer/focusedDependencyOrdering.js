// Presentation-only ordering. Relationships and sub-model membership come from
// the existing graph/model; no relationship, sign or membership is inferred.
const RELATIONSHIP_ORDER = { 'initial-condition': 0, inflow: 1, outflow: 2, equation: 3 };
const compareText = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
const compareId = (a, b) => String(a).localeCompare(String(b));

export function defaultFocusArrangement(graph) {
  // Outside neighbours are read by where they live: their home sub-model.
  if (graph?.direction === 'influences' || graph?.direction === 'boundary') return 'sub-model';
  return graph?.nodes.find(node => node.id === graph.targetId)?.kind === 'stock' ? 'relationship' : 'alphabetical';
}

export function focusOrdering(graph, { arrangeBy = defaultFocusArrangement(graph), model } = {}) {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const memberships = new Map([model?.stocks, model?.flows, model?.auxiliaries, model?.constants, model?.tableFunctions]
    .flatMap(list => list || []).map(variable => [variable.id, variable.subModelId ?? variable.sectorId]));
  const subModels = new Map((model?.subModels || model?.sectors || []).map(group => [group.id, group]));
  const relationships = new Map();
  for (const edge of graph.edges || []) {
    const id = graph.direction === 'influences' ? edge.target : edge.source;
    const rank = RELATIONSHIP_ORDER[edge.type] ?? 4;
    // A shared node is shown once. If several relationship types reach it,
    // use the earliest applicable group rather than duplicating the node.
    relationships.set(id, Math.min(relationships.get(id) ?? 4, rank));
  }
  // Boundary-view group and "more" nodes stand for variables of one sub-model.
  const membership = id => subModels.get(memberships.get(id) ?? nodes.get(id)?.homeSubModelId);
  const groupOf = id => arrangeBy === 'relationship' ? relationships.get(id) ?? 4
    : arrangeBy === 'sub-model' ? membership(id)?.id ?? null : null;
  const compareNames = (a, b) => compareText(nodes.get(a)?.name ?? a, nodes.get(b)?.name ?? b) || compareId(a, b);
  const compare = (a, b) => {
    if (arrangeBy === 'relationship') {
      const rank = groupOf(a) - groupOf(b);
      if (rank) return rank;
    } else if (arrangeBy === 'sub-model') {
      const left = membership(a), right = membership(b);
      // Missing or dangling membership is one consistent, final group.
      if (!!left !== !!right) return left ? -1 : 1;
      if (left && right) {
        const group = compareText(left.name || left.id, right.name || right.id) || compareId(left.id, right.id);
        if (group) return group;
      }
    }
    // "Show N more" ends its group.
    if (!!nodes.get(a)?.sortLast !== !!nodes.get(b)?.sortLast) return nodes.get(a)?.sortLast ? 1 : -1;
    return compareNames(a, b);
  };
  return { compare, groupOf };
}
