import { describe, test, expect } from 'vitest';
import { groupBundlableEdges, computeBundlePoint, computeBundlePoints, getBundledPath } from '../../src/ui/visual-designer/edgeBundling.js';

describe('groupBundlableEdges', () => {
  test('two edges sharing the same lane pair are grouped together', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'e2', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
    ];
    const groups = groupBundlableEdges(edges);
    expect(groups.size).toBe(1);
    expect([...groups.values()][0].sort()).toEqual(['e1', 'e2']);
  });

  test('the pair is unordered — A->B and B->A group together', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'e2', sourceSubModelId: 'smB', targetSubModelId: 'smA' },
    ];
    expect(groupBundlableEdges(edges).size).toBe(1);
  });

  test('a lone edge for a pair (no partner) is pruned from the result entirely', () => {
    const edges = [{ id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB' }];
    expect(groupBundlableEdges(edges).size).toBe(0);
  });

  test('a same-lane edge (equal ids) is never grouped', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smA' },
      { id: 'e2', sourceSubModelId: 'smA', targetSubModelId: 'smA' },
    ];
    expect(groupBundlableEdges(edges).size).toBe(0);
  });

  test('an edge with a null sub-model id on either end is never grouped', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: null, targetSubModelId: 'smB' },
      { id: 'e2', sourceSubModelId: null, targetSubModelId: 'smB' },
    ];
    expect(groupBundlableEdges(edges).size).toBe(0);
  });

  test('three different lane pairs each form their own group', () => {
    const edges = [
      { id: 'a1', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'a2', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'b1', sourceSubModelId: 'smA', targetSubModelId: 'smC' },
      { id: 'b2', sourceSubModelId: 'smC', targetSubModelId: 'smA' },
      { id: 'lone', sourceSubModelId: 'smB', targetSubModelId: 'smC' },
    ];
    const groups = groupBundlableEdges(edges);
    expect(groups.size).toBe(2); // smA::smB and smA::smC — "lone" has no partner
  });
});

describe('computeBundlePoint', () => {
  test('a single member: the bundle point is exactly its own midpoint', () => {
    const point = computeBundlePoint([{ sourceX: 0, sourceY: 0, targetX: 100, targetY: 0 }]);
    expect(point).toEqual({ x: 50, y: 0 });
  });

  test('two members: the bundle point is the centroid of both midpoints', () => {
    const point = computeBundlePoint([
      { sourceX: 0, sourceY: 0, targetX: 100, targetY: 0 },   // midpoint (50, 0)
      { sourceX: 0, sourceY: 100, targetX: 100, targetY: 100 }, // midpoint (50, 100)
    ]);
    expect(point).toEqual({ x: 50, y: 50 });
  });
});

describe('computeBundlePoints', () => {
  test('bundled edges get the SAME shared point', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 0, targetX: 200, targetY: 0 },
      { id: 'e2', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 100, targetX: 200, targetY: 100 },
    ];
    const points = computeBundlePoints(edges);
    expect(points.get('e1')).toEqual(points.get('e2'));
  });

  test('an unbundled (lone) edge has no entry at all', () => {
    const edges = [{ id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 0, targetX: 200, targetY: 0 }];
    expect(computeBundlePoints(edges).has('e1')).toBe(false);
  });

  test('empty input produces an empty map, never throws', () => {
    expect(computeBundlePoints([]).size).toBe(0);
  });
});

describe('getBundledPath', () => {
  test('the built path starts and ends at exactly the given source/target points', () => {
    const { path } = getBundledPath(0, 0, 200, 0, { x: 100, y: 100 });
    expect(path.startsWith('M0,0')).toBe(true);
    expect(path.endsWith('200,0')).toBe(true);
  });

  test('a strength of 0 collapses to a straight line through the endpoints (no pull toward the bundle point)', () => {
    const { labelX, labelY } = getBundledPath(0, 0, 200, 0, { x: 100, y: 500 }, 0);
    // With zero pull, the curve's own midpoint sits on the straight chord between the endpoints.
    expect(labelX).toBeCloseTo(100, 5);
    expect(labelY).toBeCloseTo(0, 5);
  });

  test('a higher strength pulls the curve\'s midpoint closer to the bundle point', () => {
    const low = getBundledPath(0, 0, 200, 0, { x: 100, y: 500 }, 0.2);
    const high = getBundledPath(0, 0, 200, 0, { x: 100, y: 500 }, 0.8);
    expect(high.labelY).toBeGreaterThan(low.labelY);
  });
});
