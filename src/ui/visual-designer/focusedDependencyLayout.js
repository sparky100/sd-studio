// Pure, deterministic layout for a temporary focused dependency graph.
// Coordinates are returned separately; neither the graph nor saved model is changed.
import { focusOrdering, defaultFocusArrangement } from './focusedDependencyOrdering.js';

export function layoutFocusedDependencies(graph, options = {}) {
  if (!graph) return null;
  if (graph.direction === 'both') return layoutBothSides(graph, options);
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

// The gap above the both-ways row. The two links between the target and each
// partner are drawn as a lens across it (feedbackLensPath), with a label on
// each side, so it has to be tall enough for both labels.
export const FEEDBACK_ROW_GAP = 120;

// Both directions: the dependency layout on the left, the influence layout on
// the right, the target at the origin, and variables reachable both ways in a
// row below. Running the one-direction layout on each SIDE (rather than on the
// union) is what keeps the columns meaningful: on the union the target and
// every feedback partner would collapse into one SCC and share a column.
function layoutBothSides(graph, options) {
  const nodeWidth = options.nodeWidth ?? 180;
  const nodeHeight = options.nodeHeight ?? 64;
  const columnGap = options.columnGap ?? 90;
  const rowGap = options.rowGap ?? 28;
  const ordering = focusOrdering(graph, options);
  const targetId = graph.targetId;
  const nodes = graph.nodes || [];
  const sideOf = node => node.focusSide || (node.id === targetId ? 'target' : 'upstream');
  const upstream = nodes.filter(node => sideOf(node) === 'upstream');
  const downstream = nodes.filter(node => sideOf(node) === 'downstream');
  const both = nodes.filter(node => sideOf(node) === 'both');
  const upIds = new Set([targetId, ...upstream.map(node => node.id), ...both.map(node => node.id)]);
  const downIds = new Set([targetId, ...downstream.map(node => node.id), ...both.map(node => node.id)]);
  const sideLayout = (ids, direction) => layoutFocusedDependencies({
    targetId,
    direction,
    nodes: nodes.filter(node => ids.has(node.id)),
    edges: (graph.edges || []).filter(edge => ids.has(edge.source) && ids.has(edge.target)),
  }, options);
  const up = sideLayout(upIds, 'dependencies');
  const down = sideLayout(downIds, 'influences');
  const positions = { [targetId]: { x: 0, y: 0 } };
  for (const node of upstream) positions[node.id] = up.positions[node.id] || { x: -(nodeWidth + columnGap), y: 0 };
  for (const node of downstream) positions[node.id] = down.positions[node.id] || { x: nodeWidth + columnGap, y: 0 };
  const feedbackIds = [];
  if (both.length > 0) {
    const bottom = Math.max(0, ...Object.values(positions).map(point => point.y + nodeHeight));
    const ordered = [...both].sort((a, b) => ordering.compare(a.id, b.id));
    const total = ordered.length * nodeWidth + (ordered.length - 1) * columnGap;
    const startX = -total / 2 + nodeWidth / 2;
    ordered.forEach((node, index) => {
      positions[node.id] = { x: startX + index * (nodeWidth + columnGap), y: bottom + (options.feedbackGap ?? FEEDBACK_ROW_GAP) };
      feedbackIds.push(node.id);
    });
  }
  const xs = Object.values(positions).map(point => point.x);
  const ys = Object.values(positions).map(point => point.y);
  const minX = Math.min(0, ...xs);
  const maxX = Math.max(0, ...xs);
  const minY = Math.min(0, ...ys);
  const maxY = Math.max(0, ...ys);
  return {
    positions,
    nodeWidth,
    nodeHeight,
    width: maxX - minX + nodeWidth,
    height: maxY - minY + nodeHeight,
    feedbackIds,
  };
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
// Phone loops: boxes about 112 x 50, a circle for up to 8 variables.
export const COMPACT_NODE_WIDTH = 112;
export const COMPACT_NODE_HEIGHT = 50;
export const COMPACT_RING_MAX = 8;

// One feedback loop, read round in order. The dependency layout above folds a
// loop into a single column (it is one strongly connected component), so a
// loop gets its own: variables round a circle, clockwise from the top, with
// each node's handles turned to face its neighbours. On a narrow screen the
// loop is a single column read top to bottom, closing back up the side.
// Returns `handles` ({ [id]: { source, target } } as 'top' | 'right' |
// 'bottom' | 'left') and `closingEdgeId` for the column's return edge.
export function layoutLoopRing(graph, options = {}) {
  if (!graph) return null;
  if (options.compact) {
    // A phone: smaller boxes and a tighter circle, so a short loop is still a
    // ring; a longer one becomes a two-column racetrack (layoutLoopRacetrack).
    const compactNodes = [...(graph.nodes || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const size = { nodeWidth: COMPACT_NODE_WIDTH, nodeHeight: COMPACT_NODE_HEIGHT };
    if (compactNodes.length > COMPACT_RING_MAX) return layoutLoopRacetrack(compactNodes, size);
    return layoutLoopRing(graph, { ...size, spacing: COMPACT_NODE_WIDTH + 44, minRadius: 70, compact: false });
  }
  const nodeWidth = options.nodeWidth ?? 180;
  const nodeHeight = options.nodeHeight ?? 64;
  const nodes = [...(graph.nodes || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const count = nodes.length;
  const positions = {};
  const handles = {};
  if (options.vertical) {
    const rowGap = options.rowGap ?? 56;
    nodes.forEach((node, i) => {
      positions[node.id] = { x: 0, y: i * (nodeHeight + rowGap) };
      // Down the column, except the last step, which leaves the bottom
      // node's right side and runs back up beside the column into the top
      // node's right side, clear of the nodes and labels in between.
      handles[node.id] = { source: i === count - 1 && count > 1 ? 'right' : 'bottom', target: i === 0 && count > 1 ? 'right' : 'top' };
    });
    const last = nodes.at(-1)?.id, first = nodes[0]?.id;
    const closing = count > 1 ? (graph.edges || []).find(edge => edge.source === last && edge.target === first) : null;
    return { positions, handles, closingEdgeId: closing?.id ?? null, nodeWidth, nodeHeight,
      width: nodeWidth, height: count ? count * nodeHeight + (count - 1) * rowGap : 0 };
  }
  // A long loop on an oval spreads thinly round a huge circle; a rectangle
  // keeps the same reading order (clockwise from the top left) in far less
  // room. Each node faces the neighbours either side of it.
  if (count > (options.ringMax ?? 12)) return layoutLoopRectangle(nodes, { nodeWidth, nodeHeight, ...options });
  // Neighbours at least `spacing` apart (centre to centre) can't overlap:
  // two boxes overlap only when their centres are closer than the box
  // diagonal, which `spacing` exceeds. Longer loops widen into an oval,
  // which only moves nodes further apart.
  const spacing = options.spacing ?? Math.hypot(nodeWidth, nodeHeight) + 70;
  const baseRadius = count > 1 ? Math.max(options.minRadius ?? 150, spacing / (2 * Math.sin(Math.PI / count))) : 0;
  // The node centres sit on a true circle (the same radius across and up and
  // down), so the ring reads as a circle.
  const stretch = 1;
  // A diagonal step (a tie) heads sideways, so the handles read the same as on an oval.
  const side = (x, y) => Math.abs(x) >= Math.abs(y) - 1e-9 ? (x >= 0 ? 'right' : 'left') : (y >= 0 ? 'bottom' : 'top');
  const opposite = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' };
  // A two-variable loop sits side by side, so it reads left to right and
  // its two links arch over the top and back underneath: a landscape oval.
  const start = count === 2 ? Math.PI : -Math.PI / 2;
  const angleOf = i => start + (2 * Math.PI * i) / Math.max(count, 1);
  nodes.forEach((node, i) => {
    const angle = angleOf(i);
    // The direction of travel round the ring: out on the side it heads to,
    // in on the side it comes from.
    const out = side(-Math.sin(angle) * stretch, Math.cos(angle));
    handles[node.id] = { source: out, target: opposite[out] };
  });
  // The box at the very top takes its links on its sides, so its neighbours
  // meet it from above: the one before it sends from its top centre and the
  // one after it receives on its top centre, and the links sweep over into
  // the top box's sides rather than running across in an S. Likewise the
  // boxes either side of the one at the very bottom (an even ring) meet it
  // from their bottom centres.
  if (count > 2) {
    const at = i => nodes[(i + count) % count].id;
    handles[at(-1)].source = 'top';
    handles[at(1)].target = 'top';
    if (count % 2 === 0) {
      const bottom = count / 2;
      handles[at(bottom - 1)].source = 'bottom';
      handles[at(bottom + 1)].target = 'bottom';
    }
  }
  const centreOf = (i, radius) => ({ x: Math.cos(angleOf(i)) * radius * stretch, y: Math.sin(angleOf(i)) * radius });
  // A step that leaves a box's side and enters another's top or bottom (the
  // diagonal boxes either side of the left and right ones) hooks sideways and
  // straight back unless the second box sits well clear of the first box's
  // outer edge. Widen the whole circle until every such step has room to
  // sweep down (or up) in one gentle curve; it stays a circle.
  const SWEEP_ROOM = 44;
  const horizontal = h => h === 'left' || h === 'right';
  const steepSteps = nodes.map((node, i) => {
    const next = nodes[(i + 1) % count];
    const out = handles[node.id].source, into = handles[next.id].target;
    if (horizontal(out) && !horizontal(into)) return { from: i, to: (i + 1) % count, sign: out === 'right' ? 1 : -1 };
    if (!horizontal(out) && horizontal(into)) return { from: (i + 1) % count, to: i, sign: into === 'right' ? 1 : -1 };
    return null;
  }).filter(step => step && count > 2 && options.spacing === undefined);
  let radius = baseRadius;
  for (let guard = 0; guard < 60 && steepSteps.length; guard++) {
    // `from` owns the sideways handle, `to` the top or bottom one.
    const clear = steepSteps.every(({ from, to, sign }) => {
      const edge = centreOf(from, radius).x + sign * nodeWidth / 2;
      return sign * (centreOf(to, radius).x - edge) >= SWEEP_ROOM - 1e-6;
    });
    if (clear) break;
    radius += 8;
  }
  nodes.forEach((node, i) => {
    const c = centreOf(i, radius);
    positions[node.id] = { x: Math.round(c.x - nodeWidth / 2), y: Math.round(c.y - nodeHeight / 2) };
  });
  const xs = Object.values(positions).map(p => p.x), ys = Object.values(positions).map(p => p.y);
  // `arcs`: every step is drawn as an arc bowing away from the ring's centre
  // (loopArcPath), so the links read round as one loop; `centre` is where the
  // loop's R/B marker goes, in the same coordinates as `positions`.
  return { positions, handles, closingEdgeId: null, nodeWidth, nodeHeight, arcs: count > 1, centre: { x: 0, y: 0 },
    width: count ? Math.max(...xs) + nodeWidth - Math.min(...xs) : 0,
    height: count ? Math.max(...ys) + nodeHeight - Math.min(...ys) : 0 };
}

// A long loop on a phone: two columns, read clockwise. It runs along the top
// to the right column, down it, back along the bottom to the left column and
// up it, so it is closed at both ends and no longer than a column (a circle of
// ten or more boxes would be wider than the screen). An odd count leaves the
// top left empty.
function layoutLoopRacetrack(nodes, { nodeWidth, nodeHeight, columnGap = 96, rowGap = 38 }) {
  const count = nodes.length;
  const right = Math.ceil(count / 2), left = count - right;
  const step = nodeHeight + rowGap;
  const positions = {}, handles = {};
  nodes.forEach((node, i) => {
    if (i < right) {
      positions[node.id] = { x: columnGap / 2, y: i * step };
      handles[node.id] = { source: i === right - 1 ? 'left' : 'bottom', target: i === 0 ? 'left' : 'top' };
    } else {
      const j = i - right;
      positions[node.id] = { x: -columnGap / 2 - nodeWidth, y: (right - 1 - j) * step };
      handles[node.id] = { source: j === left - 1 ? 'right' : 'top', target: j === 0 ? 'right' : 'bottom' };
    }
  });
  const height = (right - 1) * step + nodeHeight;
  return { positions, handles, closingEdgeId: null, nodeWidth, nodeHeight, arcs: true,
    centre: { x: 0, y: height / 2 }, width: 2 * nodeWidth + columnGap, height };
}

function layoutLoopRectangle(nodes, { nodeWidth, nodeHeight, columnGap = 150, rowGap = 60 }) {
  const count = nodes.length;
  // As many columns as rows: a node is about twice as wide (with its gap)
  // as it is tall, so this comes out landscape on screen. The perimeter
  // holds every node with at most one spare slot.
  const rows = Math.max(2, Math.ceil((count + 4) / 4));
  let cols = rows;
  while (2 * (cols + rows) - 4 > count + 1 && cols > 2) cols--;
  const slots = [];
  for (let c = 0; c < cols; c++) slots.push([c, 0]);
  for (let r = 1; r < rows; r++) slots.push([cols - 1, r]);
  for (let c = cols - 2; c >= 0; c--) slots.push([c, rows - 1]);
  for (let r = rows - 2; r >= 1; r--) slots.push([0, r]);
  const positions = {};
  nodes.forEach((node, i) => {
    const [c, r] = slots[Math.floor((i * slots.length) / count)];
    positions[node.id] = { x: c * (nodeWidth + columnGap), y: r * (nodeHeight + rowGap) };
  });
  const side = (dx, dy) => Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
  const handles = {};
  nodes.forEach((node, i) => {
    const here = positions[node.id];
    const next = positions[nodes[(i + 1) % count].id], previous = positions[nodes[(i - 1 + count) % count].id];
    handles[node.id] = { source: side(next.x - here.x, next.y - here.y), target: side(previous.x - here.x, previous.y - here.y) };
  });
  const width = cols * nodeWidth + (cols - 1) * columnGap, height = rows * nodeHeight + (rows - 1) * rowGap;
  // Drawn with the same arcs and R/B marker as a ring, so a long loop differs
  // from a short one only in shape, not in how its links are drawn.
  return { positions, handles, closingEdgeId: null, nodeWidth, nodeHeight, arcs: true,
    centre: { x: width / 2, y: height / 2 }, width, height };
}

// A loop step drawn as a curve that leaves its source handle and enters its
// target handle head on, pulled out at least `minPull` px. React Flow's own
// bezier scales its pull with the distance along the handle's axis, so two
// handles facing the same way at the same height (both tops of a side-by-side
// pair) get no pull at all and the link draws as a straight line. Here the
// pull grows with the gap between the handles, so such a pair arches outward
// and the two links of a two-variable loop make an oval. Returns the SVG path
// and the curve's midpoint for the label.
export function loopArcPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, minPull = 40, pullRatio = 0.4 }) {
  const facing = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
  const [sdx, sdy] = facing[sourcePosition] ?? facing.right;
  const [tdx, tdy] = facing[targetPosition] ?? facing.left;
  const pull = Math.max(minPull, pullRatio * Math.hypot(targetX - sourceX, targetY - sourceY));
  const c1x = sourceX + sdx * pull, c1y = sourceY + sdy * pull;
  const c2x = targetX + tdx * pull, c2y = targetY + tdy * pull;
  // A cubic bezier at t = 0.5.
  const labelX = 0.125 * sourceX + 0.375 * c1x + 0.375 * c2x + 0.125 * targetX;
  const labelY = 0.125 * sourceY + 0.375 * c1y + 0.375 * c2y + 0.125 * targetY;
  const r = value => Math.round(value * 10) / 10;
  return { path: `M${r(sourceX)},${r(sourceY)} C${r(c1x)},${r(c1y)} ${r(c2x)},${r(c2y)} ${r(targetX)},${r(targetY)}`, labelX, labelY };
}

// A link between the focused variable and a partner in the both-ways row
// below it. The pair usually has a link each way, so each link is a curve from
// the upper box's bottom to the lower box's top, shifted and bowed to one
// side of its own direction of travel: the two links of a pair make a lens
// rather than lying on one line, and every partner gets its own lens instead
// of running round the target's sides (where the links of two partners
// crossed). The label sits a third of the way along from the link's own
// source, so the labels of the two links are staggered, not side by side.
// `source` and `target` are boxes: { x, y, width, height } with x, y the
// top-left corner. Returns the SVG path and the label point.
export function feedbackLensPath(source, target, { spread = 12, bow = 26, labelAt = 0.33 } = {}) {
  const down = source.y + source.height / 2 <= target.y + target.height / 2;
  const upper = down ? source : target;
  const lower = down ? target : source;
  const upperCx = upper.x + upper.width / 2;
  const lowerCx = lower.x + lower.width / 2;
  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
  // Lean each anchor towards the other box, staying clear of the corners.
  const upperPoint = { x: upperCx + clamp((lowerCx - upperCx) / 2, upper.width / 2 - 28), y: upper.y + upper.height };
  const lowerPoint = { x: lowerCx + clamp((upperCx - lowerCx) / 4, lower.width / 2 - 28), y: lower.y };
  const from = down ? upperPoint : lowerPoint;
  const to = down ? lowerPoint : upperPoint;
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const ux = (to.x - from.x) / length, uy = (to.y - from.y) / length;
  // One side of the direction of travel; a link back the other way gets the other side.
  const nx = -uy, ny = ux;
  const face = down ? 1 : -1;
  const pull = Math.max(30, 0.35 * Math.abs(to.y - from.y));
  const sx = from.x + nx * spread, sy = from.y;
  const tx = to.x + nx * spread, ty = to.y;
  const c1x = sx + nx * bow, c1y = sy + face * pull + ny * bow;
  const c2x = tx + nx * bow, c2y = ty - face * pull + ny * bow;
  const at = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;
  const r = value => Math.round(value * 10) / 10;
  return {
    path: `M${r(sx)},${r(sy)} C${r(c1x)},${r(c1y)} ${r(c2x)},${r(c2y)} ${r(tx)},${r(ty)}`,
    labelX: at(sx, c1x, c2x, tx, labelAt),
    labelY: at(sy, c1y, c2y, ty, labelAt),
  };
}
