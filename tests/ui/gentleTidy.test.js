import { describe, expect, test } from 'vitest';
import { computeGentleTidy } from '../../src/ui/visual-designer/gentleTidy.js';
import { computeLayoutMetrics } from '../../src/ui/visual-designer/layoutMetrics.js';

const box = (id, x, y, width = 100, height = 40) => ({ id, x, y, width, height });
const apply = (rects, positions) => rects.map(r => ({ ...r, ...(positions[r.id] || {}) }));

describe('computeGentleTidy', () => {
  test('leaves a diagram with no crammed pairs exactly as it is', () => {
    const rects = [box('a', 0, 0), box('b', 200, 0), box('c', 0, 100)];
    expect(computeGentleTidy(rects)).toEqual({ positions: {}, remaining: 0 });
  });

  test('separates two overlapping nodes along the shorter axis, each moving half', () => {
    // 90px of x overlap, only 30px of y overlap: pushing apart vertically is the shorter move.
    const result = computeGentleTidy([box('a', 0, 0), box('b', 10, 10)]);
    expect(result.remaining).toBe(0);
    expect(result.positions.a.x).toBe(0);
    expect(result.positions.b.x).toBe(10);
    expect(result.positions.b.y - (result.positions.a.y + 40)).toBeCloseTo(24, 1);
    expect(result.positions.a.y).toBeCloseTo(-27, 1);
  });

  test('only movable nodes move; a fixed node is an obstacle', () => {
    const result = computeGentleTidy([box('pinned', 0, 0), box('free', 20, 5)], { movableIds: ['free'] });
    expect(result.positions.pinned).toBeUndefined();
    expect(result.positions.free.y).toBeCloseTo(64, 1);
  });

  test('two fixed nodes are left alone and not reported', () => {
    expect(computeGentleTidy([box('a', 0, 0), box('b', 0, 0)], { movableIds: [] })).toEqual({ positions: {}, remaining: 0 });
  });

  test('a crowded pile ends with no overlaps and no tight pairs, and distant nodes stay put', () => {
    const pile = Array.from({ length: 8 }, (_, i) => box(`n${i}`, i * 15, i * 7));
    const far = box('far', 3000, 3000);
    const rects = [...pile, far];
    const { positions, remaining } = computeGentleTidy(rects);
    expect(remaining).toBe(0);
    expect(positions.far).toBeUndefined();
    const metrics = computeLayoutMetrics({ nodes: apply(rects, positions), edges: [] });
    expect(metrics.nodeOverlapCount).toBe(0);
    expect(metrics.tightPairCount).toBe(0);
  });

  test('is deterministic', () => {
    const rects = Array.from({ length: 12 }, (_, i) => box(`n${i}`, (i % 4) * 60, Math.floor(i / 4) * 30));
    expect(computeGentleTidy(rects)).toEqual(computeGentleTidy(rects));
  });
});
