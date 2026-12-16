import { describe, expect, test } from 'vitest';
import { layoutFocusedDependencies, layoutSubModelBoundary, BOUNDARY_MAX_ROWS, FEEDBACK_ROW_GAP, feedbackLensPath } from '../../src/ui/visual-designer/focusedDependencyLayout.js';
import { defaultFocusArrangement } from '../../src/ui/visual-designer/focusedDependencyOrdering.js';

const graph = (ids, edges, targetId = ids[ids.length - 1]) => ({
  targetId,
  nodes: ids.map(id => ({ id })),
  edges: edges.map(([source, target]) => ({ source, target })),
});

const orderedRows = (layout, ids) => [...ids].sort((a, b) => layout.positions[a].y - layout.positions[b].y);
const orderingGraph = {
  targetId: 'target', nodes: [
    { id: 'target', kind: 'stock', name: 'Target' },
    { id: 'init-z', name: 'Zulu' }, { id: 'init-a', name: 'Alpha' },
    { id: 'in-z', name: 'Zulu' }, { id: 'in-a', name: 'Alpha' },
    { id: 'out-z', name: 'Zulu' }, { id: 'out-a', name: 'Alpha' },
    { id: 'eq-z', name: 'Zulu' }, { id: 'eq-a', name: 'Alpha' },
  ],
  edges: ['initial-condition', 'inflow', 'outflow', 'equation'].flatMap((type, i) =>
    ['z', 'a'].map(suffix => ({ source: `${['init', 'in', 'out', 'eq'][i]}-${suffix}`, target: 'target', type }))),
};

describe('Focus arrangements', () => {
  test('context defaults distinguish stock dependencies, other dependencies and influences', () => {
    expect(defaultFocusArrangement(orderingGraph)).toBe('relationship');
    expect(defaultFocusArrangement({ ...orderingGraph, nodes: [{ id: 'target', kind: 'flow' }] })).toBe('alphabetical');
    expect(defaultFocusArrangement({ ...orderingGraph, direction: 'influences' })).toBe('sub-model');
    expect(defaultFocusArrangement({ ...orderingGraph, direction: 'boundary' })).toBe('sub-model');
  });

  test.each(['dependencies', 'influences'])('%s groups actual relationships in order, alphabetically within each', direction => {
    const input = { ...orderingGraph, direction, edges: orderingGraph.edges.map(edge => direction === 'influences'
      ? { ...edge, source: edge.target, target: edge.source } : edge) };
    const ids = input.nodes.filter(node => node.id !== 'target').map(node => node.id);
    const before = JSON.stringify(input);
    const layout = layoutFocusedDependencies(input, { arrangeBy: 'relationship' });
    expect(orderedRows(layout, ids)).toEqual(['init-a', 'init-z', 'in-a', 'in-z', 'out-a', 'out-z', 'eq-a', 'eq-z']);
    expect(layout.positions['init-z'].y - layout.positions['init-a'].y).toBe(92);
    expect(layout.positions['in-a'].y - layout.positions['init-z'].y).toBe(104);
    for (const id of ids) expect(Math.sign(layout.positions[id].x)).toBe(direction === 'influences' ? 1 : -1);
    noOverlaps(layout);
    expect(JSON.stringify(input)).toBe(before);
  });

  test('alphabetical uses display names and stable ids for duplicate names without extra group spacing', () => {
    const input = { ...orderingGraph, nodes: orderingGraph.nodes.map(node => node.id === 'eq-z' ? { ...node, name: 'Beta' } : node) };
    const layout = layoutFocusedDependencies(input, { arrangeBy: 'alphabetical' });
    expect(orderedRows(layout, input.nodes.filter(node => node.id !== 'target').map(node => node.id))).toEqual([
      'eq-a', 'in-a', 'init-a', 'out-a', 'eq-z', 'in-z', 'init-z', 'out-z',
    ]);
    expect(layout.positions['in-a'].y - layout.positions['eq-a'].y).toBe(92);
  });

  test.each(['dependencies', 'influences'])('%s sub-model ordering uses membership, not graph positions, with unassigned last', direction => {
    const input = { ...orderingGraph, direction, edges: orderingGraph.edges.map(edge => direction === 'influences'
      ? { ...edge, source: edge.target, target: edge.source } : edge) };
    const model = { subModels: [{ id: 'z', name: 'Alpha group' }, { id: 'a', name: 'Zulu group' }],
      auxiliaries: input.nodes.map(node => ({ ...node,
        subModelId: node.id.startsWith('out-') ? 'z' : node.id.startsWith('in-') ? 'a' : node.id.startsWith('init-') ? 'missing' : undefined,
      })), graph: { nodes: { 'eq-a': { x: -999, y: -999 }, 'out-a': { x: 900, y: 900 } } } };
    const layout = layoutFocusedDependencies(input, { arrangeBy: 'sub-model', model });
    expect(orderedRows(layout, input.nodes.filter(node => node.id !== 'target').map(node => node.id))).toEqual([
      'out-a', 'out-z', 'in-a', 'in-z', 'eq-a', 'init-a', 'eq-z', 'init-z',
    ]);
    expect(layout.positions['out-z'].y - layout.positions['out-a'].y).toBe(92);
    expect(layout.positions['in-a'].y - layout.positions['out-z'].y).toBe(104);
    noOverlaps(layout);
  });

  test('legacy sector membership and duplicate sub-model names have stable group identities', () => {
    const input = graph(['root', 'a', 'b', 'c'], [['a', 'root'], ['b', 'root'], ['c', 'root']], 'root');
    const model = { sectors: [{ id: 'z', name: 'Same' }, { id: 'a', name: 'Same' }], auxiliaries: [
      { id: 'a', sectorId: 'z' }, { id: 'b', sectorId: 'a' }, { id: 'c', sectorId: 'z' },
    ] };
    expect(orderedRows(layoutFocusedDependencies(input, { arrangeBy: 'sub-model', model }), ['a', 'b', 'c'])).toEqual(['b', 'a', 'c']);
  });

  test('shared variables with several relationship types use the first applicable group and appear once', () => {
    const input = { ...orderingGraph, edges: [...orderingGraph.edges, { source: 'out-z', target: 'target', type: 'initial-condition' }] };
    const layout = layoutFocusedDependencies(input, { arrangeBy: 'relationship' });
    expect(orderedRows(layout, ['init-a', 'init-z', 'out-z', 'in-a'])).toEqual(['init-a', 'init-z', 'out-z', 'in-a']);
    expect(Object.keys(layout.positions)).toHaveLength(input.nodes.length);
    noOverlaps(layout);
  });

  test.each(['relationship', 'sub-model', 'alphabetical'])('%s ordering is deterministic across repeated calls and shuffled input', arrangeBy => {
    const input = orderingGraph;
    const before = JSON.stringify(input);
    const first = layoutFocusedDependencies(input, { arrangeBy });
    expect(layoutFocusedDependencies(input, { arrangeBy })).toEqual(first);
    expect(layoutFocusedDependencies({ ...input, nodes: [...input.nodes].reverse(), edges: [...input.edges].reverse() }, { arrangeBy })).toEqual(first);
    expect(JSON.stringify(input)).toBe(before);
  });

  test.each(['dependencies', 'influences'])('%s expansion of a deeper column preserves existing node coordinates and row order', direction => {
    const input = { ...graph(['root', 'a', 'b'], [['a', 'root'], ['b', 'root']], 'root'), direction };
    if (direction === 'influences') input.edges = input.edges.map(edge => ({ source: edge.target, target: edge.source }));
    const extra = ['x', 'y', 'z'];
    const expanded = { ...input, nodes: [...input.nodes, ...extra.map(id => ({ id }))],
      edges: [...input.edges, ...extra.map(id => direction === 'influences' ? { source: 'a', target: id } : { source: id, target: 'a' })] };
    for (const arrangeBy of ['relationship', 'sub-model', 'alphabetical']) {
      const before = layoutFocusedDependencies(input, { arrangeBy });
      const after = layoutFocusedDependencies(expanded, { arrangeBy });
      for (const id of ['root', 'a', 'b']) expect(after.positions[id]).toEqual(before.positions[id]);
      expect(orderedRows(after, extra)).toEqual(extra);
      expect(layoutFocusedDependencies(input, { arrangeBy })).toEqual(before);
      noOverlaps(after);
    }
  });
});

function noOverlaps(result) {
  const boxes = Object.values(result.positions);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      expect(Math.abs(a.x - b.x) >= result.nodeWidth || Math.abs(a.y - b.y) >= result.nodeHeight).toBe(true);
    }
  }
}

describe('layoutFocusedDependencies', () => {
  test('B2-01 single target', () => {
    const result = layoutFocusedDependencies(graph(['target'], []));
    expect(Object.keys(result.positions)).toEqual(['target']);
    expect(result.positions.target.x).toBeGreaterThanOrEqual(0);
    noOverlaps(result);
  });
  test('B2-02 immediate upstream inputs are left of target', () => {
    const result = layoutFocusedDependencies(graph(['a', 'b', 'target'], [['a', 'target'], ['b', 'target']]));
    expect(result.positions.a.x).toBeLessThan(result.positions.target.x);
    expect(result.positions.b.x).toBeLessThan(result.positions.target.x);
    noOverlaps(result);
  });
  test('B2-03 shared inputs are positioned once', () => {
    const result = layoutFocusedDependencies(graph(['shared', 'a', 'b', 'target'], [
      ['shared', 'a'], ['shared', 'b'], ['a', 'target'], ['b', 'target'],
    ]));
    expect(Object.keys(result.positions)).toHaveLength(4);
    expect(result.positions.shared.x).toBeLessThan(result.positions.a.x);
    noOverlaps(result);
  });
  test('B2-04 expanded chains are layered and compact', () => {
    const result = layoutFocusedDependencies(graph(['root', 'middle', 'target'], [['root', 'middle'], ['middle', 'target']]));
    expect(result.positions.root.x).toBeLessThan(result.positions.middle.x);
    expect(result.positions.middle.x).toBeLessThan(result.positions.target.x);
    expect(result.width).toBeLessThan(1000);
    noOverlaps(result);
  });
  test('B2-05 feedback cycles terminate and are placed', () => {
    const result = layoutFocusedDependencies(graph(['a', 'b', 'target'], [
      ['a', 'b'], ['b', 'a'], ['b', 'target'],
    ]));
    expect(Object.keys(result.positions)).toHaveLength(3);
    expect(result.positions.a.x).toBeLessThan(result.positions.target.x);
    noOverlaps(result);
  });
  test('B2-06 no overlap for a wide layer', () => {
    const ids = Array.from({ length: 25 }, (_, i) => 'input-' + i);
    const result = layoutFocusedDependencies(graph([...ids, 'target'], ids.map(id => [id, 'target'])));
    noOverlaps(result);
  });
  test('B2-07 deterministic regardless of input order', () => {
    const a = graph(['z', 'a', 'target'], [['z', 'target'], ['a', 'target']]);
    const b = graph(['target', 'a', 'z'], [['a', 'target'], ['z', 'target']], 'target');
    expect(layoutFocusedDependencies(a)).toEqual(layoutFocusedDependencies(b));
  });
  test('B2-08 inputs remain unchanged', () => {
    const input = graph(['a', 'target'], [['a', 'target']]);
    const before = JSON.stringify(input);
    layoutFocusedDependencies(input);
    expect(JSON.stringify(input)).toBe(before);
  });

  test('influences progress rightwards using the same dimensions and spacing', () => {
    const input = { ...graph(['root', 'a', 'b', 'end'], [
      ['root', 'a'], ['root', 'b'], ['a', 'end'], ['b', 'end'],
    ], 'root'), direction: 'influences' };
    const before = JSON.stringify(input);
    const result = layoutFocusedDependencies(input);
    expect(result.positions.root.x).toBe(0);
    expect(result.positions.a.x).toBe(result.nodeWidth + 90);
    expect(result.positions.b.x).toBe(result.positions.a.x);
    expect(result.positions.end.x).toBeGreaterThan(result.positions.a.x);
    noOverlaps(result);
    expect(JSON.stringify(input)).toBe(before);
    expect(layoutFocusedDependencies({ ...input, nodes: [...input.nodes].reverse(), edges: [...input.edges].reverse() })).toEqual(result);
  });

  test('influences retain finite cycle groups with downstream nodes on the right', () => {
    const input = { ...graph(['a', 'b', 'end'], [['a', 'b'], ['b', 'a'], ['b', 'end']], 'a'), direction: 'influences' };
    const result = layoutFocusedDependencies(input);
    expect(result.positions.a.x).toBe(result.positions.b.x);
    expect(result.positions.end.x).toBeGreaterThan(result.positions.a.x);
    noOverlaps(result);
  });
});

describe('both-directions layout', () => {
  const both = {
    targetId: 'target', direction: 'both',
    nodes: [
      { id: 'target', name: 'Target', focusSide: 'target' },
      { id: 'up-a', name: 'Up A', focusSide: 'upstream' },
      { id: 'up-b', name: 'Up B', focusSide: 'upstream' },
      { id: 'down', name: 'Down', focusSide: 'downstream' },
      { id: 'loop', name: 'Loop', focusSide: 'both' },
    ],
    edges: [
      { source: 'up-a', target: 'target', type: 'equation' },
      { source: 'up-b', target: 'target', type: 'equation' },
      { source: 'target', target: 'down', type: 'equation' },
      { source: 'loop', target: 'target', type: 'equation' },
      { source: 'target', target: 'loop', type: 'equation' },
    ],
  };

  test('dependencies stay left, influences right, both-ways nodes below the target', () => {
    const layout = layoutFocusedDependencies(both, { arrangeBy: 'alphabetical' });
    expect(layout.positions.target).toEqual({ x: 0, y: 0 });
    expect(layout.positions['up-a'].x).toBeLessThan(0);
    expect(layout.positions['up-b'].x).toBeLessThan(0);
    expect(layout.positions.down.x).toBeGreaterThan(0);
    expect(layout.positions.loop.y).toBeGreaterThan(Math.max(layout.positions.target.y, layout.positions.down.y));
    expect(layout.feedbackIds).toEqual(['loop']);
    noOverlaps(layout);
  });

  test('no both-ways row when every node is on one side', () => {
    const layout = layoutFocusedDependencies({ ...both,
      nodes: both.nodes.filter(node => node.id !== 'loop'),
      edges: both.edges.filter(edge => edge.source !== 'loop' && edge.target !== 'loop'),
    });
    expect(layout.feedbackIds).toEqual([]);
    expect(layout.positions.down.x).toBeGreaterThan(0);
  });
});

describe('both-ways row with two partners (the runner model\'s injury)', () => {
  // injury is filled by getting_injured and drained by healing, and both
  // flows read injury: two partners in the row, running_capacity on the right.
  const injury = {
    targetId: 'injury', direction: 'both',
    nodes: [
      { id: 'injury', name: 'injury', focusSide: 'target' },
      { id: 'getting_injured', name: 'getting_injured', focusSide: 'both' },
      { id: 'healing', name: 'healing', focusSide: 'both' },
      { id: 'running_capacity', name: 'running_capacity', focusSide: 'downstream' },
    ],
    edges: [
      { source: 'getting_injured', target: 'injury', type: 'inflow' },
      { source: 'healing', target: 'injury', type: 'outflow' },
      { source: 'injury', target: 'getting_injured', type: 'equation' },
      { source: 'injury', target: 'healing', type: 'equation' },
      { source: 'injury', target: 'running_capacity', type: 'equation' },
    ],
  };
  const box = (layout, id) => ({ ...layout.positions[id], width: layout.nodeWidth, height: layout.nodeHeight });

  test('the row leaves room under the target for a lens to each partner', () => {
    const layout = layoutFocusedDependencies(injury, { arrangeBy: 'alphabetical' });
    expect(layout.feedbackIds).toEqual(['getting_injured', 'healing']);
    for (const id of layout.feedbackIds) {
      expect(layout.positions[id].y).toBe(layout.nodeHeight + FEEDBACK_ROW_GAP);
    }
    noOverlaps(layout);
  });

  test('the two links of a pair bow apart and their labels are staggered', () => {
    const layout = layoutFocusedDependencies(injury, { arrangeBy: 'alphabetical' });
    const down = feedbackLensPath(box(layout, 'injury'), box(layout, 'getting_injured'));
    const up = feedbackLensPath(box(layout, 'getting_injured'), box(layout, 'injury'));
    // Both run from the target's bottom to the partner's top.
    const start = path => path.match(/^M([-\d.]+),([-\d.]+)/).slice(1).map(Number);
    expect(start(down.path)[1]).toBe(layout.nodeHeight);
    expect(start(up.path)[1]).toBe(layout.positions.getting_injured.y);
    // Not on one line: the curves are on opposite sides of the pair.
    expect(Math.abs(down.labelX - up.labelX)).toBeGreaterThan(20);
    // A label is a third of the way along its own link, so they don't sit side by side.
    expect(up.labelY - down.labelY).toBeGreaterThan(30);
  });

  test('each partner\'s lens stays on its own side of the target', () => {
    const layout = layoutFocusedDependencies(injury, { arrangeBy: 'alphabetical' });
    const centre = layout.nodeWidth / 2;
    for (const id of layout.feedbackIds) {
      const side = Math.sign(layout.positions[id].x + layout.nodeWidth / 2 - centre);
      for (const lens of [feedbackLensPath(box(layout, 'injury'), box(layout, id)), feedbackLensPath(box(layout, id), box(layout, 'injury'))]) {
        expect(Math.sign(lens.labelX - centre)).toBe(side);
      }
    }
  });
});

describe('sub-model boundary layout', () => {
  const boundary = (nodes, edges) => ({
    targetId: 'sm', direction: 'boundary',
    nodes: [{ id: 'sm', kind: 'subModel', name: 'Core' }, ...nodes.map(id => ({ id, name: id }))],
    edges: edges.map(([source, target]) => ({ source, target })),
  });

  test('inputs sit left, outputs right, the sub-model in the middle', () => {
    const layout = layoutSubModelBoundary(boundary(['in1', 'in2', 'out'], [['in1', 'sm'], ['in2', 'sm'], ['sm', 'out']]));
    expect(layout.positions.sm).toEqual({ x: 0, y: 0 });
    expect(layout.positions.in1.x).toBeLessThan(0);
    expect(layout.positions.in2.x).toBe(layout.positions.in1.x);
    expect(layout.positions.out.x).toBeGreaterThan(0);
    expect(layout.positions.in1.y).not.toBe(layout.positions.in2.y);
  });

  test('a variable that both feeds and reads the sub-model goes in a row below, not a side column', () => {
    const layout = layoutSubModelBoundary(boundary(['in', 'loop', 'out'], [['in', 'sm'], ['loop', 'sm'], ['sm', 'loop'], ['sm', 'out']]));
    const { loop, in: input, out } = layout.positions;
    expect(loop.x).toBe(0);
    expect(loop.y).toBeGreaterThan(Math.max(input.y, out.y) + layout.nodeHeight);
    expect(layout.height).toBeGreaterThan(layout.nodeHeight * 2);
    // The view turns only the feedback partner's handles round.
    expect(layout.feedbackIds).toEqual(['loop']);
  });

  test('no two nodes share a position', () => {
    const layout = layoutSubModelBoundary(boundary(['a', 'b', 'c', 'd'], [['a', 'sm'], ['b', 'sm'], ['sm', 'b'], ['c', 'sm'], ['sm', 'c'], ['sm', 'd']]));
    const keys = Object.values(layout.positions).map(p => `${p.x},${p.y}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  // Outside variables live in home sub-models a, b and c.
  const grouped = (counts, extra = {}) => {
    const ids = Object.entries(counts).flatMap(([group, n]) => Array.from({ length: n }, (_, i) => `${group}${i}`));
    return {
      graph: boundary(ids, ids.map(id => [id, 'sm'])),
      model: { auxiliaries: ids.map(id => ({ id, name: id, subModelId: id[0] })),
        subModels: [{ id: 'sm', name: 'Core' }, { id: 'a', name: 'Alpha' }, { id: 'b', name: 'Bravo' }, { id: 'c', name: 'Charlie' }], ...extra },
    };
  };
  const columnsOf = (layout, ids) => new Set(ids.map(id => layout.positions[id].x));

  test('sorts each side by name: nodes used to be passed to an id comparison and stayed unsorted', () => {
    const layout = layoutSubModelBoundary(boundary(['zeta', 'alpha', 'mid'], [['zeta', 'sm'], ['alpha', 'sm'], ['mid', 'sm']]), { arrangeBy: 'alphabetical' });
    const { alpha, mid, zeta } = layout.positions;
    expect(alpha.y).toBeLessThan(mid.y);
    expect(mid.y).toBeLessThan(zeta.y);
  });

  test('arranged by sub-model, each home sub-model is one labelled block', () => {
    const { graph, model } = grouped({ b: 2, a: 3 });
    const layout = layoutSubModelBoundary(graph, { model, arrangeBy: 'sub-model' });
    expect(layout.groups.map(g => [g.groupId, g.count])).toEqual([['a', 3], ['b', 2]]);
    for (const id of ['a0', 'a1', 'a2']) {
      const p = layout.positions[id], block = layout.groups[0];
      expect(p.y).toBeGreaterThan(block.y);
      expect(p.y + layout.nodeHeight).toBeLessThan(block.y + block.height);
    }
    // Alphabetical has no blocks and keeps one column.
    expect(layoutSubModelBoundary(graph, { model, arrangeBy: 'alphabetical' }).groups).toEqual([]);
  });

  test(`a side longer than ${BOUNDARY_MAX_ROWS} rows wraps outward into more columns`, () => {
    const { graph, model } = grouped({ a: 5, b: 5, c: 5 });
    const layout = layoutSubModelBoundary(graph, { model, arrangeBy: 'sub-model' });
    const xs = [...columnsOf(layout, graph.nodes.filter(n => n.id !== 'sm').map(n => n.id))].sort((p, q) => q - p);
    expect(xs).toHaveLength(3);
    expect(xs.every(x => x < 0)).toBe(true);
    // Blocks are kept whole when they fit in a column.
    for (const group of ['a', 'b', 'c']) expect(columnsOf(layout, [0, 1, 2, 3, 4].map(i => `${group}${i}`)).size).toBe(1);
    expect(layout.width).toBeGreaterThan((layout.nodeWidth + 90) * 3);
  });

  test('a block longer than a column starts a fresh column and continues in the next', () => {
    const { graph, model } = grouped({ a: 2, b: 11 });
    const layout = layoutSubModelBoundary(graph, { model, arrangeBy: 'sub-model' });
    expect(layout.groups.map(g => [g.groupId, g.count, g.continued])).toEqual([['a', 2, false], ['b', 8, false], ['b', 3, true]]);
    expect(layout.positions.b0.x).not.toBe(layout.positions.a0.x);
  });
});

