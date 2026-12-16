import { describe, test, expect } from 'vitest';
import { computeAutoLayout, backfillGraphPositions, relayoutKinds, nodeDim } from '../../src/ui/visual-designer/autoLayout.js';
import { toGhostNodeId } from '../../src/ui/visual-designer/ghosts.js';

describe('computeAutoLayout', () => {
  test('returns a position for every node', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const edges = [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }];
    const positions = computeAutoLayout(nodes, edges);
    expect(Object.keys(positions).sort()).toEqual(['a', 'b', 'c']);
    for (const id of ['a', 'b', 'c']) {
      expect(typeof positions[id].x).toBe('number');
      expect(typeof positions[id].y).toBe('number');
    }
  });

  test('a connected chain lays out along the rank axis, not all on top of each other', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const edges = [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }];
    const positions = computeAutoLayout(nodes, edges);
    const xs = new Set([positions.a.x, positions.b.x, positions.c.x]);
    expect(xs.size).toBeGreaterThan(1); // left-to-right rank order (default rankdir 'LR')
  });

  test('handles an empty graph without throwing', () => {
    expect(() => computeAutoLayout([], [])).not.toThrow();
    expect(computeAutoLayout([], [])).toEqual({});
  });

  test('handles fully disconnected nodes (no edges) without throwing', () => {
    const positions = computeAutoLayout([{ id: 'x' }, { id: 'y' }], []);
    expect(Object.keys(positions)).toEqual(['x', 'y']);
  });

  test('silently ignores an edge referencing an unknown node id', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }];
    const edges = [{ source: 'a', target: 'ghost' }];
    expect(() => computeAutoLayout(nodes, edges)).not.toThrow();
  });

  test('is deterministic for the same input', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }];
    const edges = [{ source: 'a', target: 'b' }];
    expect(computeAutoLayout(nodes, edges)).toEqual(computeAutoLayout(nodes, edges));
  });

  // An edge with no weight must lay out identically to one with an explicit
  // weight of 1 — dagre's own default — so every existing caller/test that
  // predates the `weight` option (VisualDesigner.jsx's stock/flow pipes
  // used to call this with no weight at all) keeps behaving exactly as
  // before.
  test('an edge with no weight field behaves the same as weight: 1', () => {
    const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const noWeight = computeAutoLayout(nodes, [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }]);
    const explicitWeight1 = computeAutoLayout(nodes, [{ source: 'a', target: 'b', weight: 1 }, { source: 'b', target: 'c', weight: 1 }]);
    expect(noWeight).toEqual(explicitWeight1);
  });

  // Edge weight is what lets VisualDesigner.jsx's handleAutoLayout keep the
  // stock-flow backbone dominant (weight 3) while still feeding causal
  // links into the graph (weight 1) instead of excluding them entirely.
  // Empirically verified this exact topology/weight pair reproducibly
  // changes the resulting layout (not every topology is weight-sensitive —
  // a fully symmetric one can resolve ties the same way regardless of
  // weight — this asymmetric one, where 'b' has an extra pull toward 'e',
  // reliably is).
  test('changing an edge weight can change the resulting layout', () => {
    function run(bWeight, cWeight) {
      const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }];
      const edges = [
        { source: 'a', target: 'b', weight: bWeight }, { source: 'b', target: 'd', weight: bWeight },
        { source: 'a', target: 'c', weight: cWeight }, { source: 'c', target: 'd', weight: cWeight },
        { source: 'b', target: 'e', weight: 1 },
      ];
      return computeAutoLayout(nodes, edges);
    }
    expect(run(1, 1)).not.toEqual(run(1, 5));
  });

  // Regression guard: a causal loop (e.g. this session's own reinforcing/
  // balancing loop-pattern shape, patterns.js) is a literal 2-node cycle.
  // Confirmed directly in dagre's source that it always breaks cycles
  // internally (acyclic.run/undo) regardless of the acyclicer option, so
  // this must never throw or hang — this also exercises the new
  // acyclicer: 'greedy' config path end-to-end.
  test('a 2-node cycle (e.g. a reinforcing/balancing causal loop) does not throw and returns finite, distinct positions', () => {
    const nodes = [{ id: 'x' }, { id: 'y' }];
    const edges = [{ source: 'x', target: 'y', weight: 1 }, { source: 'y', target: 'x', weight: 1 }];
    let positions;
    expect(() => { positions = computeAutoLayout(nodes, edges); }).not.toThrow();
    expect(Number.isFinite(positions.x.x)).toBe(true);
    expect(Number.isFinite(positions.x.y)).toBe(true);
    expect(Number.isFinite(positions.y.x)).toBe(true);
    expect(Number.isFinite(positions.y.y)).toBe(true);
    expect(positions.x).not.toEqual(positions.y);
  });

  // Regression guard for the "larger FlowNode" change (flows went 64→84px):
  // autoLayout used to assume every node is a uniform 140x60 box and derive
  // each node's top-left from that same box, so a flow rendered 28px left
  // and 12px below the center dagre actually placed it at — broken alignment
  // with the stock-flow backbone. With per-kind sizing, same-row nodes must
  // share a center line regardless of their different sizes.
  test('per-kind dimensions keep same-row nodes center-aligned', () => {
    const positions = computeAutoLayout(
      [{ id: 's', kind: 'stock' }, { id: 'f', kind: 'flow' }],
      [{ source: 's', target: 'f' }],
    );
    // Stock renders 140x65, flow 88x76 (measured Dec 2026; 2G3 — was 84x84) — their top-left
    // y must differ by exactly half the height difference so their
    // centers line up. Under the old uniform sizing they were identical.
    // Positions are whole pixels, so an odd height centres within half a pixel.
    expect(Math.abs((positions.f.y + 76 / 2) - (positions.s.y + 65 / 2))).toBeLessThanOrEqual(0.5);
    expect(positions.f.y).not.toBe(positions.s.y);
  });

  // computeAutoLayout threads a per-node `size` through to nodeDim (below)
  // for every node it lays out -- confirmed here at the wrapper level with
  // a plain smoke test (dagre's own internal centering makes asserting on
  // exact returned x/y coordinates for this brittle -- see nodeDim's own
  // direct unit tests for the actual override-wins-over-the-table
  // assertion).
  test('a node carrying a size field lays out without throwing, alongside one that does not', () => {
    const positions = computeAutoLayout(
      [{ id: 'a', kind: 'flow' }, { id: 'b', kind: 'flow', size: { width: 84, height: 200 } }],
      [{ source: 'a', target: 'b' }],
    );
    expect(positions.a).toBeTruthy();
    expect(positions.b).toBeTruthy();
  });

  test('omitting size on every node behaves identically to not passing the field at all', () => {
    const nodes = [{ id: 'a', kind: 'flow' }, { id: 'b', kind: 'flow' }];
    const edges = [{ source: 'a', target: 'b' }];
    const withUndefinedSize = nodes.map(n => ({ ...n, size: undefined }));
    expect(computeAutoLayout(withUndefinedSize, edges)).toEqual(computeAutoLayout(nodes, edges));
  });
});

describe('nodeDim', () => {
  test('a size override (live-measured -- e.g. a node grown taller to fit a long wrapped name) wins over the fixed per-kind table', () => {
    expect(nodeDim('flow', { width: 84, height: 200 })).toEqual({ width: 84, height: 200 });
  });

  test('omitting a size override falls back to the fixed per-kind table, exactly as before this option existed', () => {
    // flow's table entry is { width: 88, height: 76 } (measured Dec 2026;
    // earlier 88x64, and an 84x84 circle before 2G3) — see nodeShapes.js's
    // NODE_SHAPES.flow.
    expect(nodeDim('flow')).toEqual({ width: 88, height: 76 });
    expect(nodeDim('stock')).toEqual({ width: 140, height: 65 });
  });

  test('a partial override (missing width or height) is ignored, falling back to the table rather than laying out at an incomplete size', () => {
    expect(nodeDim('flow', { width: 84 })).toEqual({ width: 88, height: 76 });
    expect(nodeDim('flow', { height: 200 })).toEqual({ width: 88, height: 76 });
  });
});

describe('backfillGraphPositions', () => {
  function sourcelessFlowModel() {
    return {
      stocks: [{ id: 's1', name: 'deferred_backlog' }],
      flows: [{ id: 'f1', name: 'backlog_growth', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
      graph: { nodes: {} },
    };
  }

  test('a fully positionless model gets every node placed, none overlapping exactly', () => {
    const updated = backfillGraphPositions(sourcelessFlowModel());
    expect(updated.graph.nodes.s1).toBeTruthy();
    expect(updated.graph.nodes.f1).toBeTruthy();
    // Regression guard for the reported bug: a source-less flow and its
    // destination stock must not land at the exact same position.
    expect(updated.graph.nodes.s1).not.toEqual(updated.graph.nodes.f1);
    // backfillGraphPositions must tag each variable with its kind so the
    // flow is laid out at its real 88x76 size (2G3 -- was 84x84) and
    // shares the stock's center line (would fail if it fell back to the
    // uniform 140x60 box).
    // Positions are whole pixels, so an odd height centres within half a pixel.
    expect(Math.abs((updated.graph.nodes.f1.y + 76 / 2) - (updated.graph.nodes.s1.y + 65 / 2))).toBeLessThanOrEqual(0.5);
  });

  test('a model with some existing positions keeps those untouched and only fills the gaps', () => {
    const model = sourcelessFlowModel();
    model.graph.nodes.s1 = { x: 999, y: 999 };
    const updated = backfillGraphPositions(model);
    expect(updated.graph.nodes.s1).toEqual({ x: 999, y: 999 }); // untouched
    expect(updated.graph.nodes.f1).toBeTruthy(); // filled in
    expect(updated.graph.nodes.f1).not.toEqual({ x: 999, y: 999 });
  });

  test('a model missing no positions returns unchanged (same reference)', () => {
    const model = sourcelessFlowModel();
    model.graph.nodes.s1 = { x: 1, y: 1 };
    model.graph.nodes.f1 = { x: 2, y: 2 };
    expect(backfillGraphPositions(model)).toBe(model);
  });

  test('handles a model with no graph field at all', () => {
    const model = sourcelessFlowModel();
    delete model.graph;
    const updated = backfillGraphPositions(model);
    expect(updated.graph.nodes.s1).toBeTruthy();
    expect(updated.graph.nodes.f1).toBeTruthy();
  });

  test('covers constants and table functions too, not just stocks/flows', () => {
    const model = {
      stocks: [], flows: [], auxiliaries: [],
      constants: [{ id: 'c1', name: 'base_budget' }],
      tableFunctions: [{ id: 'tf1', name: 'price_curve' }],
      causalLinks: [], graph: { nodes: {} },
    };
    const updated = backfillGraphPositions(model);
    expect(updated.graph.nodes.c1).toBeTruthy();
    expect(updated.graph.nodes.tf1).toBeTruthy();
  });

  test('uses causal link topology too, when present', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'a1', name: 'x' }, { id: 'a2', name: 'y' }],
      constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'a2', polarity: '+' }],
      graph: { nodes: {} },
    };
    const updated = backfillGraphPositions(model);
    expect(updated.graph.nodes.a1.x).not.toEqual(updated.graph.nodes.a2.x); // laid out along rank axis
  });

  test('an empty model does not throw and is a no-op', () => {
    const model = { stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], graph: { nodes: {} } };
    expect(() => backfillGraphPositions(model)).not.toThrow();
    expect(backfillGraphPositions(model)).toBe(model);
  });
});

describe('relayoutKinds', () => {
  // Regression guard for the reported bug: a stock/flow subset left at
  // whatever scattered position a full-type (stock+flow+aux+constant)
  // layout gave it must get a fresh position once relayoutKinds runs,
  // not fall back to the stale one it was passed.
  test('recomputes positions for the targeted kinds, not whatever was passed in', () => {
    const nodes = [
      { id: 's1', type: 'stock', position: { x: 999, y: 999 } },
      { id: 'f1', type: 'flow', position: { x: 999, y: 999 } },
    ];
    const edges = [{ id: 'e1', source: 's1', target: 'f1', type: 'pipeFlow' }];
    const { nodes: result } = relayoutKinds({ nodes, edges }, ['stock', 'flow']);
    const s1 = result.find(n => n.id === 's1');
    const f1 = result.find(n => n.id === 'f1');
    expect(s1.position).not.toEqual({ x: 999, y: 999 });
    expect(f1.position).not.toEqual({ x: 999, y: 999 });
  });

  test('leaves non-targeted-kind nodes completely untouched (same position, same object)', () => {
    const nodes = [
      { id: 's1', type: 'stock', position: { x: 999, y: 999 } },
      { id: 'f1', type: 'flow', position: { x: 999, y: 999 } },
      { id: 'a1', type: 'auxiliary', position: { x: 5, y: 5 } },
    ];
    const edges = [{ id: 'e1', source: 's1', target: 'f1', type: 'pipeFlow' }];
    const { nodes: result, edges: resultEdges } = relayoutKinds({ nodes, edges }, ['stock', 'flow']);
    const a1 = result.find(n => n.id === 'a1');
    expect(a1).toBe(nodes[2]); // same object reference -- untouched
    expect(a1.position).toEqual({ x: 5, y: 5 });
    expect(resultEdges).toBe(edges); // edges are never modified
  });

  test('excludes ghost nodes from the layout input', () => {
    const nodes = [
      { id: 's1', type: 'stock', position: { x: 0, y: 0 } },
      { id: 'f1', type: 'flow', position: { x: 0, y: 0 } },
      { id: toGhostNodeId('g1'), type: 'auxiliary', position: { x: 50, y: 50 } },
    ];
    const edges = [{ id: 'e1', source: 's1', target: 'f1', type: 'pipeFlow' }];
    expect(() => relayoutKinds({ nodes, edges }, ['stock', 'flow', 'auxiliary'])).not.toThrow();
    const { nodes: result } = relayoutKinds({ nodes, edges }, ['stock', 'flow', 'auxiliary']);
    const ghost = result.find(n => n.id === toGhostNodeId('g1'));
    expect(ghost.position).toEqual({ x: 50, y: 50 }); // untouched -- excluded from layout input
  });

  test('is deterministic for the same input', () => {
    const nodes = [
      { id: 's1', type: 'stock', position: { x: 999, y: 999 } },
      { id: 'f1', type: 'flow', position: { x: 999, y: 999 } },
    ];
    const edges = [{ id: 'e1', source: 's1', target: 'f1', type: 'pipeFlow' }];
    expect(relayoutKinds({ nodes, edges }, ['stock', 'flow'])).toEqual(relayoutKinds({ nodes, edges }, ['stock', 'flow']));
  });

  test('no nodes matching the given kinds is a no-op, same nodes/edges references returned', () => {
    const nodes = [{ id: 's1', type: 'stock', position: { x: 1, y: 1 } }];
    const edges = [];
    const result = relayoutKinds({ nodes, edges }, ['tableFunction']);
    expect(result.nodes).toBe(nodes);
    expect(result.edges).toBe(edges);
  });
});
