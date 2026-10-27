// Pure, deterministic layout for a temporary focused dependency graph.
// Coordinates are returned separately; neither the graph nor saved model is changed.
export function layoutFocusedDependencies(graph, options = {}) {
  if (!graph) return null;
  const nodeWidth = options.nodeWidth ?? 180;
  const nodeHeight = options.nodeHeight ?? 64;
  const columnGap = options.columnGap ?? 90;
  const rowGap = options.rowGap ?? 28;
  const nodes = [...(graph.nodes || [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const ids = new Set(nodes.map(n => n.id));
  const adjacency = new Map(nodes.map(n => [n.id, []]));
  for (const edge of graph.edges || []) {
    if (ids.has(edge.source) && ids.has(edge.target)) adjacency.get(edge.source).push(edge.target);
  }
  for (const neighbors of adjacency.values()) neighbors.sort();

  // Tarjan SCCs collapse feedback loops before assigning columns.
  let index = 0;
  const stack = [], onStack = new Set(), indices = new Map(), low = new Map(), components = [];
  function visit(v) {
    indices.set(v, index);
    low.set(v, index++);
    stack.push(v);
    onStack.add(v);
    for (const w of adjacency.get(v)) {
      if (!indices.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v), indices.get(w)));
    }
    if (low.get(v) === indices.get(v)) {
      const component = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      components.push(component.sort());
    }
  }
  for (const node of nodes) if (!indices.has(node.id)) visit(node.id);

  const componentOf = new Map();
  components.forEach((members, i) => members.forEach(id => componentOf.set(id, i)));
  const incoming = components.map(() => new Set());
  for (const edge of graph.edges || []) {
    const from = componentOf.get(edge.source), to = componentOf.get(edge.target);
    if (from !== undefined && to !== undefined && from !== to) incoming[to].add(from);
  }
  const targetComponent = componentOf.get(graph.targetId);
  const influences = graph.direction === 'influences';
  const neighbours = influences ? components.map(() => new Set()) : incoming;
  if (influences) {
    for (const edge of graph.edges || []) {
      const from = componentOf.get(edge.source), to = componentOf.get(edge.target);
      if (from !== undefined && to !== undefined && from !== to) neighbours[from].add(to);
    }
  }
  // Traverse upstream for Dependencies and downstream for Influences. The
  // same SCCs, spacing and row ordering serve both directions.
  const depth = new Map();
  function assign(component, level) {
    if ((depth.get(component) ?? -1) >= level) return;
    depth.set(component, level);
    for (const neighbour of neighbours[component]) assign(neighbour, level + 1);
  }
  if (targetComponent !== undefined) assign(targetComponent, 0);
  const maxDepth = Math.max(0, ...depth.values());
  const columns = new Map();
  components.forEach((members, component) => {
    const level = depth.get(component) ?? maxDepth + 1;
    if (!columns.has(level)) columns.set(level, []);
    columns.get(level).push(...members);
  });

  const positions = {};
  for (const [level, members] of columns) {
    members.sort();
    const height = members.length * nodeHeight + Math.max(0, members.length - 1) * rowGap;
    members.forEach((id, row) => {
      positions[id] = {
        x: (influences ? level : maxDepth + 1 - level) * (nodeWidth + columnGap),
        y: row * (nodeHeight + rowGap) - height / 2 + nodeHeight / 2,
      };
    });
  }
  // Normalise coordinates to nonnegative values for easy React Flow integration.
  const minX = Math.min(0, ...Object.values(positions).map(p => p.x));
  const minY = Math.min(0, ...Object.values(positions).map(p => p.y));
  for (const p of Object.values(positions)) { p.x -= minX; p.y -= minY; }
  return { positions, nodeWidth, nodeHeight, width: Math.max(0, ...Object.values(positions).map(p => p.x + nodeWidth)), height: Math.max(0, ...Object.values(positions).map(p => p.y + nodeHeight)) };
}
