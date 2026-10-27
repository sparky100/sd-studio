import { describe, expect, test } from 'vitest';
import { layoutFocusedDependencies } from '../../src/ui/visual-designer/focusedDependencyLayout.js';

const graph = (ids, edges, targetId = ids[ids.length - 1]) => ({
  targetId,
  nodes: ids.map(id => ({ id })),
  edges: edges.map(([source, target]) => ({ source, target })),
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
