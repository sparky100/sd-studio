import { describe, test, expect } from 'vitest';
import { assessLayoutQuality, LAYOUT_QUALITY_MIN_NODES, LAYOUT_QUALITY_MIN_TIGHT_PAIRS } from '../../src/ui/visual-designer/layoutQuality.js';

function stock(id, extra = {}) {
  return { id, name: id.toUpperCase(), initialEquation: '1', ...extra };
}

function model(nodes, extra = {}) {
  return {
    id: 'layout-quality-test',
    stocks: Object.keys(nodes).map(id => stock(id)),
    flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
    graph: { nodes, ...extra },
  };
}

describe('assessLayoutQuality', () => {
  test('a model with no positioned nodes reports nothing to do', () => {
    expect(assessLayoutQuality(model({}))).toMatchObject({ show: false, nodeCount: 0, canPreview: false });
    expect(assessLayoutQuality(null)).toMatchObject({ show: false });
  });

  test('a real overlap is reported with preview available', () => {
    const result = assessLayoutQuality(model({ a: { x: 0, y: 0 }, b: { x: 50, y: 0 } }));
    expect(result).toMatchObject({ show: true, nodeCount: 2, overlapCount: 1, tightPairCount: 1, crampedPairCount: 0, pinnedOnly: false, canPreview: true });
  });

  test('unpositioned and hidden nodes are ignored', () => {
    // b has no position, c overlaps a but is hidden.
    const base = model({ a: { x: 0, y: 0 }, c: { x: 50, y: 0 } });
    expect(assessLayoutQuality(base, { hiddenIds: new Set(['c']) }).show).toBe(false);
    const unpositioned = { ...base, stocks: [...base.stocks, stock('b')] };
    expect(assessLayoutQuality(unpositioned, { hiddenIds: new Set(['c']) }).nodeCount).toBe(1);
  });

  test('kinds not currently shown on the canvas are ignored', () => {
    const m = {
      ...model({ a: { x: 0, y: 0 } }),
      auxiliaries: [{ id: 'x', name: 'X', equation: '1' }],
      graph: { nodes: { a: { x: 0, y: 0 }, x: { x: 50, y: 0 } } },
    };
    expect(assessLayoutQuality(m, { visibleKinds: new Set(['stock', 'flow']) }).show).toBe(false);
    expect(assessLayoutQuality(m, { visibleKinds: new Set(['stock', 'flow', 'auxiliary']) }).overlapCount).toBe(1);
  });

  test('hidden ghosts are not counted as independent nodes', () => {
    const m = {
      ...model({ a: { x: 0, y: 0 } }, { ghosts: [{ id: 'g1', variableId: 'x', x: 0, y: 0 }] }),
      auxiliaries: [{ id: 'x', name: 'X', equation: '1' }],
    };
    expect(assessLayoutQuality(m).overlapCount).toBe(1);
    expect(assessLayoutQuality(m, { hiddenIds: new Set(['x']) }).overlapCount).toBe(0);
  });

  test('tight pairs need a sufficiently large model and enough of them', () => {
    // 140-wide stock: a 150px x-offset leaves a 10px gap (tight, not overlapping).
    const tightPair = (prefix, x, y) => ({ [`${prefix}1`]: { x, y }, [`${prefix}2`]: { x: x + 150, y } });
    const tiny = model({ ...tightPair('a', 0, 0), ...tightPair('b', 0, 300) }); // 4 nodes, 2 tight pairs
    expect(LAYOUT_QUALITY_MIN_NODES).toBeGreaterThan(4);
    expect(tiny.stocks).toHaveLength(4);
    expect(assessLayoutQuality(tiny).show).toBe(false);

    const sixWithTwo = model({
      ...tightPair('a', 0, 0), ...tightPair('b', 0, 300),
      c: { x: 0, y: 1200 }, d: { x: 500, y: 1200 },
    });
    expect(sixWithTwo.stocks).toHaveLength(6);
    expect(assessLayoutQuality(sixWithTwo, { minTightPairsForHint: LAYOUT_QUALITY_MIN_TIGHT_PAIRS }).show).toBe(false);

    const sixWithThree = model({ ...tightPair('a', 0, 0), ...tightPair('b', 0, 300), ...tightPair('c', 0, 600) });
    expect(sixWithThree.stocks).toHaveLength(6);
    expect(assessLayoutQuality(sixWithThree)).toMatchObject({
      show: true, nodeCount: 6, overlapCount: 0, tightPairCount: 3, crampedPairCount: 3, canPreview: true,
    });
  });

  test('a pinned-only problem explains itself and offers no preview', () => {
    const m = model({ a: { x: 0, y: 0 }, b: { x: 50, y: 0 } }, { pinnedIds: ['a', 'b'] });
    expect(assessLayoutQuality(m)).toMatchObject({
      show: true, pinnedOnly: true, canPreview: false, pinnedProblemCount: 1, problemPairCount: 1,
    });
  });

  test('a pinned node overlapping an unpinned one can still be previewed', () => {
    const m = model({ a: { x: 0, y: 0 }, b: { x: 50, y: 0 }, c: { x: 50, y: 0 } }, { pinnedIds: ['a', 'b'] });
    const result = assessLayoutQuality(m);
    expect(result.pinnedOnly).toBe(false);
    expect(result.canPreview).toBe(true);
    expect(result.pinnedProblemCount).toBe(1);
    expect(result.problemPairCount).toBeGreaterThan(1);
  });
});
