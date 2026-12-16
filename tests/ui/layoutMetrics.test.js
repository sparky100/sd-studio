import { describe, test, expect } from 'vitest';
import { computeLayoutMetrics, buildLayoutMetricsInput } from '../../src/ui/visual-designer/layoutMetrics.js';

describe('computeLayoutMetrics — pure geometry', () => {
  function node(id, x, y, size = 100) {
    return { id, x, y, width: size, height: size };
  }

  test('empty input reports all zeros, never throws', () => {
    expect(computeLayoutMetrics({ nodes: [], edges: [] })).toEqual({
      nodeCount: 0, edgeCount: 0, edgeCrossings: 0, totalEdgeLength: 0, crossSubModelEdgeCount: 0, nodeOverlapCount: 0,
      minNodeClearance: null, tightPairCount: 0,
    });
  });

  test('a single edge between two far-apart nodes: length is the center-to-center distance, zero crossings', () => {
    const nodes = [node('a', 0, 0), node('b', 300, 0)];
    const edges = [{ source: 'a', target: 'b', crossesSubModel: false }];
    const m = computeLayoutMetrics({ nodes, edges });
    expect(m.nodeCount).toBe(2);
    expect(m.edgeCount).toBe(1);
    expect(m.totalEdgeLength).toBe(300); // centers at (50,50) and (350,50) — a 300px straight line
    expect(m.edgeCrossings).toBe(0);
  });

  test('two edges that visibly cross count exactly one crossing', () => {
    // a--c and b--d, laid out as an X: a top-left, c bottom-right, b top-right, d bottom-left.
    const nodes = [node('a', 0, 0), node('c', 400, 400), node('b', 400, 0), node('d', 0, 400)];
    const edges = [
      { source: 'a', target: 'c', crossesSubModel: false },
      { source: 'b', target: 'd', crossesSubModel: false },
    ];
    expect(computeLayoutMetrics({ nodes, edges }).edgeCrossings).toBe(1);
  });

  test('two edges sharing an endpoint are never counted as crossing, even when their lines are collinear', () => {
    // a--b and a--c, all on one line — they touch at `a` by construction, not a graph-drawing crossing.
    const nodes = [node('a', 0, 0), node('b', 200, 0), node('c', 400, 0)];
    const edges = [
      { source: 'a', target: 'b', crossesSubModel: false },
      { source: 'a', target: 'c', crossesSubModel: false },
    ];
    expect(computeLayoutMetrics({ nodes, edges }).edgeCrossings).toBe(0);
  });

  test('two edges that do not cross report zero', () => {
    const nodes = [node('a', 0, 0), node('b', 100, 0), node('c', 0, 300), node('d', 100, 300)];
    const edges = [
      { source: 'a', target: 'b', crossesSubModel: false },
      { source: 'c', target: 'd', crossesSubModel: false },
    ];
    expect(computeLayoutMetrics({ nodes, edges }).edgeCrossings).toBe(0);
  });

  test('crossSubModelEdgeCount only counts edges flagged by the caller', () => {
    const nodes = [node('a', 0, 0), node('b', 200, 0), node('c', 400, 0)];
    const edges = [
      { source: 'a', target: 'b', crossesSubModel: true },
      { source: 'b', target: 'c', crossesSubModel: false },
    ];
    expect(computeLayoutMetrics({ nodes, edges }).crossSubModelEdgeCount).toBe(1);
  });

  test('overlapping bounding boxes count once per pair, non-overlapping ones do not', () => {
    const overlapping = [node('a', 0, 0), node('b', 50, 50)]; // 100x100 boxes, 50px offset -> overlap
    expect(computeLayoutMetrics({ nodes: overlapping, edges: [] }).nodeOverlapCount).toBe(1);
    const apart = [node('a', 0, 0), node('b', 500, 500)];
    expect(computeLayoutMetrics({ nodes: apart, edges: [] }).nodeOverlapCount).toBe(0);
  });

  test('boxes that merely touch at an edge are not counted as overlapping', () => {
    const touching = [node('a', 0, 0, 100), node('b', 100, 0, 100)]; // a's right edge === b's left edge
    expect(computeLayoutMetrics({ nodes: touching, edges: [] }).nodeOverlapCount).toBe(0);
  });

  test('three mutually overlapping nodes report three pairs', () => {
    const nodes = [node('a', 0, 0), node('b', 30, 0), node('c', 15, 30)];
    expect(computeLayoutMetrics({ nodes, edges: [] }).nodeOverlapCount).toBe(3);
  });

  test('an edge referencing a node id absent from the node list is skipped, not thrown', () => {
    const nodes = [node('a', 0, 0)];
    const edges = [{ source: 'a', target: 'ghost-of-nowhere', crossesSubModel: false }];
    const m = computeLayoutMetrics({ nodes, edges });
    expect(m.edgeCount).toBe(0);
    expect(m.totalEdgeLength).toBe(0);
  });
});

// ADR-030 — layoutMetrics.js's own original blind spot: strict AABB
// overlap treats "just barely touching" and "crammed 1px apart" both as
// zero, which is why layout-baseline.md could read "0 overlaps" while the
// canvas visibly read as cramped. minNodeClearance/tightPairCount give
// that same complaint an actual number.
describe('computeLayoutMetrics — minNodeClearance / tightPairCount', () => {
  function node(id, x, y, size = 100) {
    return { id, x, y, width: size, height: size };
  }

  test('fewer than two nodes: clearance is null (undefined, not zero), never a division/crash', () => {
    expect(computeLayoutMetrics({ nodes: [], edges: [] }).minNodeClearance).toBeNull();
    expect(computeLayoutMetrics({ nodes: [node('a', 0, 0)], edges: [] }).minNodeClearance).toBeNull();
  });

  test('two well-separated nodes report their real positive gap', () => {
    const nodes = [node('a', 0, 0, 100), node('b', 300, 0, 100)]; // a's right edge at 100, b's left at 300
    const m = computeLayoutMetrics({ nodes, edges: [] });
    expect(m.minNodeClearance).toBe(200);
    expect(m.tightPairCount).toBe(0);
  });

  test('two overlapping nodes report a NEGATIVE clearance, not zero', () => {
    const nodes = [node('a', 0, 0, 100), node('b', 50, 0, 100)]; // 50px horizontal overlap
    const m = computeLayoutMetrics({ nodes, edges: [] });
    expect(m.minNodeClearance).toBeLessThan(0);
    expect(m.nodeOverlapCount).toBe(1);
  });

  test('two boxes that merely touch report exactly zero clearance', () => {
    const nodes = [node('a', 0, 0, 100), node('b', 100, 0, 100)];
    expect(computeLayoutMetrics({ nodes, edges: [] }).minNodeClearance).toBe(0);
  });

  test('a pair closer than the tight threshold (24px) but not overlapping counts toward tightPairCount', () => {
    const nodes = [node('a', 0, 0, 100), node('b', 110, 0, 100)]; // 10px gap
    const m = computeLayoutMetrics({ nodes, edges: [] });
    expect(m.minNodeClearance).toBe(10);
    expect(m.tightPairCount).toBe(1);
    expect(m.nodeOverlapCount).toBe(0);
  });

  test('minNodeClearance is the MINIMUM across every pair, not the first/last computed', () => {
    const nodes = [node('a', 0, 0, 100), node('b', 500, 0, 100), node('c', 108, 0, 100)]; // a-c: 8px gap, tightest
    const m = computeLayoutMetrics({ nodes, edges: [] });
    expect(m.minNodeClearance).toBe(8);
  });
});

describe('buildLayoutMetricsInput — model + positions -> metrics input', () => {
  const model = {
    stocks: [{ id: 's1', name: 'Stock', subModelId: 'sm1' }],
    flows: [{ id: 'f1', name: 'Flow', sourceStockId: 's1', destStockId: null, subModelId: 'sm1' }],
    auxiliaries: [{ id: 'a1', name: 'Aux', subModelId: 'sm2' }],
    constants: [{ id: 'c1', name: 'Const' }], // no subModelId
    tableFunctions: [],
    causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'f1' }, { id: 'cl2', fromId: 'c1', toId: 'a1' }],
  };
  const positions = { s1: { x: 0, y: 0 }, f1: { x: 200, y: 0 }, a1: { x: 400, y: 0 }, c1: { x: 600, y: 0 } };

  test('every positioned variable becomes a node, sized from its kind', () => {
    const { nodes } = buildLayoutMetricsInput(model, positions);
    expect(nodes.map(n => n.id).sort()).toEqual(['a1', 'c1', 'f1', 's1']);
    const stockNode = nodes.find(n => n.id === 's1');
    expect(stockNode.width).toBeGreaterThan(0);
    expect(stockNode.height).toBeGreaterThan(0);
  });

  test('a variable with no entry in the position map is skipped, not fabricated', () => {
    const { nodes } = buildLayoutMetricsInput(model, { s1: { x: 0, y: 0 } });
    expect(nodes.map(n => n.id)).toEqual(['s1']);
  });

  test('pipe edges (stock<->flow) are included alongside causal links', () => {
    const { edges } = buildLayoutMetricsInput(model, positions);
    expect(edges.some(e => e.source === 's1' && e.target === 'f1')).toBe(true);
    expect(edges.some(e => e.source === 'a1' && e.target === 'f1')).toBe(true);
    expect(edges.some(e => e.source === 'c1' && e.target === 'a1')).toBe(true);
  });

  test('an edge to/from an unpositioned node is dropped entirely, not left dangling', () => {
    const { edges } = buildLayoutMetricsInput(model, { s1: { x: 0, y: 0 }, a1: { x: 400, y: 0 }, c1: { x: 600, y: 0 } }); // f1 missing
    expect(edges.some(e => e.source === 's1' || e.target === 's1')).toBe(false);
    expect(edges.some(e => e.source === 'a1' && e.target === 'c1')).toBe(false); // that link doesn't exist in this model anyway
  });

  test('crossesSubModel is true only when both endpoints have a DIFFERENT subModelId', () => {
    const { edges } = buildLayoutMetricsInput(model, positions);
    const fToA = edges.find(e => e.source === 'a1' && e.target === 'f1'); // sm2 -> sm1: crosses
    expect(fToA.crossesSubModel).toBe(true);
    const sToF = edges.find(e => e.source === 's1' && e.target === 'f1'); // sm1 -> sm1: same
    expect(sToF.crossesSubModel).toBe(false);
    const cToA = edges.find(e => e.source === 'c1' && e.target === 'a1'); // no subModelId at all -> never "crosses"
    expect(cToA.crossesSubModel).toBe(false);
  });

  test('omitting the positions map entirely produces an empty result, not a crash', () => {
    expect(buildLayoutMetricsInput(model, null)).toEqual({ nodes: [], edges: [] });
  });
});

describe('buildLayoutMetricsInput — satelliteByConstantId option (Ticket 2)', () => {
  const model = {
    stocks: [{ id: 's1', name: 'Stock' }],
    flows: [{ id: 'f1', name: 'Flow', sourceStockId: 's1', destStockId: null }],
    auxiliaries: [],
    constants: [{ id: 'c1', name: 'Const' }],
    tableFunctions: [],
    causalLinks: [{ id: 'cl1', fromId: 'c1', toId: 'f1' }],
  };
  const positions = { s1: { x: 0, y: 0 }, f1: { x: 200, y: 0 }, c1: { x: 400, y: 0 } };

  test('a docked constant is excluded as a node entirely', () => {
    const { nodes } = buildLayoutMetricsInput(model, positions, { satelliteByConstantId: new Map([['c1', 'f1']]) });
    expect(nodes.map(n => n.id).sort()).toEqual(['f1', 's1']);
  });

  test("the docked constant's own edge to its consumer drops out too (nowhere to terminate)", () => {
    const { edges } = buildLayoutMetricsInput(model, positions, { satelliteByConstantId: new Map([['c1', 'f1']]) });
    expect(edges.some(e => e.source === 'c1')).toBe(false);
  });

  test('omitting the option reproduces the exact Ticket 1 baseline (every constant counted)', () => {
    const withOption = buildLayoutMetricsInput(model, positions);
    const withoutOption = buildLayoutMetricsInput(model, positions, {});
    expect(withOption).toEqual(withoutOption);
    expect(withOption.nodes.map(n => n.id).sort()).toEqual(['c1', 'f1', 's1']);
  });

  test('a full-node constant (not in the map) is unaffected', () => {
    const { nodes, edges } = buildLayoutMetricsInput(model, positions, { satelliteByConstantId: new Map() });
    expect(nodes.map(n => n.id)).toContain('c1');
    expect(edges.some(e => e.source === 'c1' && e.target === 'f1')).toBe(true);
  });
});

// ADR-030 — measuredSizeByNodeId/chipCountByConsumerId let this module
// see the same effective footprint laneLayout.js's own effectiveExtent
// spaces around, closing the exact blind spot that made Phase 0-3's
// baseline numbers vacuous for anything grown past its NODE_SHAPES
// default (a measured size, or a docked satellite's chip row).
describe('buildLayoutMetricsInput — measuredSizeByNodeId / chipCountByConsumerId (ADR-030)', () => {
  const model = {
    stocks: [], flows: [{ id: 'f1', name: 'Flow', sourceStockId: null, destStockId: null }],
    auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  };
  const positions = { f1: { x: 0, y: 0 } };

  test('omitting both options reproduces the exact NODE_SHAPES-only size (Phase 0-3 compatibility)', () => {
    const { nodes } = buildLayoutMetricsInput(model, positions);
    const f1 = nodes.find(n => n.id === 'f1');
    expect(f1.width).toBe(88); // flow default size (2G3 -- was an 84x84 circle)
    expect(f1.height).toBe(76);
  });

  test('a measured size overrides the NODE_SHAPES default', () => {
    const { nodes } = buildLayoutMetricsInput(model, positions, { measuredSizeByNodeId: new Map([['f1', { width: 200, height: 60 }]]) });
    const f1 = nodes.find(n => n.id === 'f1');
    expect(f1.width).toBe(200);
    expect(f1.height).toBe(60);
  });

  test('a docked chip row grows the node downward and widens it if the row is wider than the node', () => {
    const { nodes } = buildLayoutMetricsInput(model, positions, { chipCountByConsumerId: new Map([['f1', 2]]) });
    const f1 = nodes.find(n => n.id === 'f1');
    expect(f1.height).toBeGreaterThan(76); // grew to fit the chip row below
    expect(f1.width).toBeGreaterThan(88); // 2 chips (132px) wider than an 88px flow (2G3 -- was 84px)
    // Widening is centered on the node's own x -- the node's CENTER x is
    // unchanged even though its effective box is wider.
    expect(f1.x + f1.width / 2).toBeCloseTo(0 + 88 / 2, 5);
  });

  test('a chip row makes a previously-clean pair register as an overlap/tight pair', () => {
    // A second node sitting exactly at f1's original (un-widened) bottom
    // edge -- fine with no chip row, but the chip row's reserved space now
    // pushes into it.
    const twoNodeModel = {
      ...model,
      auxiliaries: [{ id: 'a1', name: 'aux' }],
      causalLinks: [{ id: 'cl1', fromId: 'f1', toId: 'a1' }],
    };
    const twoPositions = { f1: { x: 0, y: 0 }, a1: { x: 0, y: 76 } }; // sits right at f1's un-widened bottom edge (flow height is 76 since Dec 2026; was 64, and 84 before 2G3)
    const chipCountByConsumerId = new Map([['f1', 1]]);
    const withoutChip = computeLayoutMetrics(buildLayoutMetricsInput(twoNodeModel, twoPositions));
    const withChip = computeLayoutMetrics(buildLayoutMetricsInput(twoNodeModel, twoPositions, { chipCountByConsumerId }));
    expect(withoutChip.nodeOverlapCount).toBe(0);
    expect(withChip.nodeOverlapCount).toBeGreaterThan(0);
  });
});

describe('buildLayoutMetricsInput — ghost rerouting (Ticket 4, ADR-028)', () => {
  const model = {
    stocks: [], flows: [{ id: 'f1', name: 'Flow', sourceStockId: null, destStockId: null, subModelId: 'sm1' }],
    auxiliaries: [{ id: 'a1', name: 'rate', subModelId: 'sm2' }],
    constants: [], tableFunctions: [],
    causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'f1' }],
    graph: { ghosts: [{ id: 'g1', variableId: 'a1', x: 190, y: 0 }] },
  };
  // a1's primary sits far away; its ghost sits right next to f1.
  const positions = { a1: { x: 0, y: 900 }, f1: { x: 200, y: 0 } };

  test('a model with no graph.ghosts reproduces the exact pre-Ticket-4 behavior', () => {
    const noGhostModel = { ...model, graph: {} };
    const withGhosts = buildLayoutMetricsInput(model, positions);
    const without = buildLayoutMetricsInput(noGhostModel, positions);
    // Node/edge counts differ (the ghost model has one extra node) — this
    // only asserts the NO-ghost model's own shape is untouched by this
    // ticket's addition.
    expect(without.nodes.map(n => n.id).sort()).toEqual(['a1', 'f1']);
    expect(without.edges).toEqual([{ source: 'a1', target: 'f1', crossesSubModel: true }]);
    expect(withGhosts.nodes.length).toBe(3); // a1 (primary) + f1 + a1's ghost
  });

  test('a ghost entry becomes its own measured node, positioned at its own x/y', () => {
    const { nodes } = buildLayoutMetricsInput(model, positions);
    const ghostNode = nodes.find(n => n.id !== 'a1' && n.id !== 'f1');
    expect(ghostNode).toBeTruthy();
    expect(ghostNode.x).toBe(190);
    expect(ghostNode.y).toBe(0);
  });

  test('a causal link redirects to the nearest instance (the ghost, not the far-away primary)', () => {
    const { edges } = buildLayoutMetricsInput(model, positions);
    expect(edges.length).toBe(1);
    expect(edges[0].source).not.toBe('a1'); // redirected to the ghost's node id
    expect(edges[0].target).toBe('f1');
  });

  test('crossesSubModel still reflects the REAL variables, not the ghost stand-in', () => {
    const { edges } = buildLayoutMetricsInput(model, positions);
    expect(edges[0].crossesSubModel).toBe(true); // a1's home (sm2) vs f1's (sm1), unaffected by rerouting
  });

  test('a dangling ghost entry (variableId not found in the model) is skipped, not thrown', () => {
    const dangling = { ...model, graph: { ghosts: [{ id: 'g2', variableId: 'nonexistent', x: 0, y: 0 }] } };
    expect(() => buildLayoutMetricsInput(dangling, positions)).not.toThrow();
  });
});

describe('buildLayoutMetricsInput — value-only stock alias (ADR-043)', () => {
  // s1 lives in sm1 with its inflow f1; a1 in sm2 reads s1. The alias sits
  // right next to a1 and right next to f1, far from s1's primary.
  const model = {
    stocks: [{ id: 's1', name: 'reservoir', subModelId: 'sm1' }],
    flows: [{ id: 'f1', name: 'inflow', sourceStockId: null, destStockId: 's1', subModelId: 'sm1' }],
    auxiliaries: [{ id: 'a1', name: 'reader', subModelId: 'sm2' }],
    constants: [], tableFunctions: [],
    causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }],
    graph: { ghosts: [{ id: 'g1', variableId: 's1', x: 210, y: 0 }] },
  };
  const positions = { s1: { x: 0, y: 900 }, f1: { x: 200, y: 100 }, a1: { x: 220, y: 0 } };

  test('the causal link reroutes to the alias', () => {
    const { edges } = buildLayoutMetricsInput(model, positions);
    const link = edges.find(e => e.target === 'a1');
    expect(link.source).toBe('ghost:g1');
  });

  test('the pipe stays on the real stock even though the alias is nearer', () => {
    const { edges } = buildLayoutMetricsInput(model, positions);
    expect(edges.find(e => e.source === 'f1')).toMatchObject({ source: 'f1', target: 's1' });
  });
});

