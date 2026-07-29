import { describe, test, expect } from 'vitest';
import { computeAutoLayout } from '../../src/ui/visual-designer/autoLayout.js';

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
});
