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
});
