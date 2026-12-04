// Pure, deterministic layout for a temporary focused dependency graph.
// Coordinates are returned separately; neither the graph nor saved model is changed.
import { focusOrdering, defaultFocusArrangement } from './focusedDependencyOrdering.js';

export function layoutFocusedDependencies(graph, options = {}) {
  if (!graph) return null;
  const nodeWidth = options.nodeWidth ?? 180;
  const nodeHeight = options.nodeHeight ?? 64;
  const columnGap = options.columnGap ?? 90;
  const rowGap = options.rowGap ?? 28;
  const groupGap = options.groupGap ?? 12;
  const ordering = focusOrdering(graph, options);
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
    members.sort(ordering.compare);
    const offsets = [0];
    for (let row = 1; row < members.length; row++) {
      offsets[row] = offsets[row - 1] + nodeHeight + rowGap +
        (ordering.groupOf(members[row]) !== ordering.groupOf(members[row - 1]) ? groupGap : 0);
    }
    const height = offsets[members.length - 1] + nodeHeight;
    members.forEach((id, row) => {
      positions[id] = {
        x: (influences ? level : -level) * (nodeWidth + columnGap),
        y: offsets[row] - height / 2 + nodeHeight / 2,
      };
    });
  }
  // Keep the target column anchored: growing a different column must not
  // translate all existing nodes. React Flow supports negative coordinates.
  const minX = Math.min(0, ...Object.values(positions).map(p => p.x));
  const minY = Math.min(0, ...Object.values(positions).map(p => p.y));
  return { positions, nodeWidth, nodeHeight, width: Math.max(0, ...Object.values(positions).map(p => p.x + nodeWidth)) - minX, height: Math.max(0, ...Object.values(positions).map(p => p.y + nodeHeight)) - minY };
}

// Layout for a sub-model boundary graph: upstream on the left, the sub-model
// in the centre, downstream on the right. Each side is a run of blocks (one
// per home sub-model when arranged by sub-model) packed into columns of at
// most maxRows nodes, so a sub-model with many neighbours grows sideways
// instead of into one tall column.
export function layoutSubModelBoundary(graph, options = {}) {
  if (!graph) return null;
  const nodeWidth = options.nodeWidth ?? 180;
  const nodeHeight = options.nodeHeight ?? 64;
  const columnGap = options.columnGap ?? 90;
  const rowGap = options.rowGap ?? 28;
  const maxRows = Math.max(1, options.maxRows ?? BOUNDARY_MAX_ROWS);
  const ordering = focusOrdering(graph, options);
  const labelled = (options.arrangeBy ?? defaultFocusArrangement(graph)) === 'sub-model';
  const headerHeight = labelled ? options.headerHeight ?? 24 : 0;
  const blockPad = labelled ? options.blockPad ?? 8 : 0;
  const blockGap = labelled ? rowGap : options.groupGap ?? 12;
  const subModelId = graph.targetId;
  const feeds = new Set(graph.edges.filter(e => e.target === subModelId).map(e => e.source));
  const reads = new Set(graph.edges.filter(e => e.source === subModelId).map(e => e.target));
  // A variable that both feeds the sub-model and reads from it is a feedback
  // partner. It goes in its own row under the sub-model, not in either side
  // column, where the later column used to overwrite its position.
  const outside = graph.nodes.filter(n => n.id !== subModelId);
  const nodesById = new Map(outside.map(n => [n.id, n]));
  // A "Show N more" node has no edges; it stays on its group's side.
  const sideOf = n => n.kind === 'more' ? n.groupKey.split(':')[0] : null;
  const upstream = outside.filter(n => sideOf(n) === 'upstream' || (feeds.has(n.id) && !reads.has(n.id)));
  const downstream = outside.filter(n => sideOf(n) === 'downstream' || (reads.has(n.id) && !feeds.has(n.id)));
  const both = outside.filter(n => feeds.has(n.id) && reads.has(n.id));
  // ordering.compare takes ids. Passing nodes left every side unsorted.
  const byOrdering = (a, b) => ordering.compare(a.id, b.id);
  upstream.sort(byOrdering);
  downstream.sort(byOrdering);
  both.sort(byOrdering);

  const positions = {};
  const groups = [];
  const rowStep = nodeHeight + rowGap;
  // Consecutive nodes in the same group form a block; a block longer than a
  // column continues at the top of the next one.
  function placeSide(items, side) {
    const columns = [];
    let column = null;
    let previousGroup;
    for (const node of items) {
      const group = ordering.groupOf(node.id);
      const newBlock = !column || group !== previousGroup;
      const blockSize = newBlock ? items.filter(item => ordering.groupOf(item.id) === group).length : 0;
      // A block that won't fit in what is left starts a fresh column, so it
      // splits (if at all) only where it is longer than a whole column.
      if (!column || column.rows >= maxRows || (newBlock && column.rows + blockSize > maxRows)) {
        column = { rows: 0, blocks: [] };
        columns.push(column);
      }
      const block = column.blocks.at(-1);
      if (newBlock || !block || block.group !== group) column.blocks.push({ group, ids: [node.id], continued: !newBlock });
      else block.ids.push(node.id);
      column.rows++;
      previousGroup = group;
    }
    let tallest = 0;
    columns.forEach((col, index) => {
      const x = side * (index + 1) * (nodeWidth + columnGap);
      const blockHeight = block => headerHeight + blockPad * 2 + block.ids.length * rowStep - rowGap;
      const height = col.blocks.reduce((sum, block) => sum + blockHeight(block), 0) + (col.blocks.length - 1) * blockGap;
      tallest = Math.max(tallest, height);
      let y = -height / 2 + nodeHeight / 2;
      for (const block of col.blocks) {
        const top = y;
        block.ids.forEach((id, row) => {
          positions[id] = { x, y: top + headerHeight + blockPad + row * rowStep };
        });
        // A collapsed group node or "Show N more" stands for several variables.
        const count = block.ids.reduce((sum, id) => sum + (nodesById.get(id)?.represents ?? 1), 0);
        if (labelled) groups.push({ id: `${side < 0 ? 'upstream' : 'downstream'}:${index}:${block.group ?? 'none'}`,
          groupId: block.group, side: side < 0 ? 'upstream' : 'downstream', continued: block.continued, count,
          x: x - blockPad, y: top, width: nodeWidth + blockPad * 2, height: blockHeight(block) });
        y += blockHeight(block) + blockGap;
      }
    });
    return { height: tallest, columns: columns.length };
  }

  const left = placeSide(upstream, -1);
  const right = placeSide(downstream, 1);
  positions[subModelId] = { x: 0, y: 0 };
  // Feedback partners sit in a row centred under the sub-model, below the
  // taller side so no edge runs through a side node.
  const sideHeight = Math.max(left.height, right.height, nodeHeight);
  const rowWidth = both.length * nodeWidth + Math.max(0, both.length - 1) * columnGap / 2;
  both.forEach((node, i) => {
    positions[node.id] = {
      x: -rowWidth / 2 + nodeWidth / 2 + i * (nodeWidth + columnGap / 2),
      y: sideHeight / 2 + nodeHeight / 2 + rowGap * 2,
    };
  });
  const totalHeight = sideHeight + (both.length ? nodeHeight + rowGap * 2 : 0);

  return {
    positions, groups, nodeWidth, nodeHeight,
    // The view turns these nodes' handles round so the loop reads as a circle.
    feedbackIds: both.map(node => node.id),
    width: Math.max((left.columns + right.columns) * (nodeWidth + columnGap) + nodeWidth, rowWidth),
    height: totalHeight,
  };
}

export const BOUNDARY_MAX_ROWS = 8;
