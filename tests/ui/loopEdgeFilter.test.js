import { describe, test, expect } from 'vitest';
import { causalLinkIdsOnLoops, keepEdgeForLoopFilter, selectedLoopEdgeMatcher } from '../../src/ui/visual-designer/loopEdgeFilter.js';

describe('selected loop edges', () => {
  const edge = (source, target, id = 'ab', type = 'causalLink') => ({ source, target, id, type });
  test('excludes chords and parallel arrows outside the selected cycle', () => {
    const match = selectedLoopEdgeMatcher({ nodeIds: ['a', 'b', 'c'], linkIds: ['ab', 'bc', 'ca'] });
    expect(match(edge('a', 'b'))).toBe(true);
    expect(match(edge('a', 'b', 'parallel'))).toBe(false);
    expect(match(edge('a', 'c', 'ac'))).toBe(false);
    expect(match(edge('d', 'a', 'da'))).toBe(false);
  });
  test('full-analysis paths compare ordered neighbours, including ghosts', () => {
    const match = selectedLoopEdgeMatcher({ nodeIds: ['a', 'b', 'c'] }, id => id === 'ghost-a' ? 'a' : id);
    expect(match(edge('ghost-a', 'b'))).toBe(true);
    expect(match(edge('a', 'c'))).toBe(false);
    expect(match(edge('c', 'a'))).toBe(true);
  });
  test('equation edges and physical outflow pipes retain their representation', () => {
    const match = selectedLoopEdgeMatcher({ nodeIds: ['a', 'b'], linkIds: ['__eq__a__b', '__pipe__b__feedback'] });
    expect(match(edge('a', 'b', 'drawn'))).toBe(true);
    expect(match(edge('a', 'b', 'pipe', 'pipeFlow'))).toBe(true);
    expect(selectedLoopEdgeMatcher(null)(edge('x', 'y'))).toBe(true);
  });
});

describe('causalLinkIdsOnLoops (C2)', () => {
  test('collects every link id that lies on any loop', () => {
    const loops = [
      { id: 'L1', linkIds: ['cl1', 'cl2'] },
      { id: 'L2', linkIds: ['cl2', 'cl3'] },
    ];
    expect([...causalLinkIdsOnLoops(loops)].sort()).toEqual(['cl1', 'cl2', 'cl3']);
  });

  test('no loops gives an empty set, never throws', () => {
    expect(causalLinkIdsOnLoops([]).size).toBe(0);
    expect(causalLinkIdsOnLoops(undefined).size).toBe(0);
  });
});

describe('keepEdgeForLoopFilter (C2)', () => {
  const loopLinkIds = new Set(['cl1']);

  test('with the filter off, every edge is kept', () => {
    expect(keepEdgeForLoopFilter({ id: 'cl9', type: 'causalLink' }, { loopOnly: false, loopLinkIds })).toBe(true);
  });

  test('with the filter on, a causal link off every loop is hidden', () => {
    expect(keepEdgeForLoopFilter({ id: 'cl9', type: 'causalLink' }, { loopOnly: true, loopLinkIds })).toBe(false);
  });

  test('with the filter on, a causal link on a loop is kept', () => {
    expect(keepEdgeForLoopFilter({ id: 'cl1', type: 'causalLink' }, { loopOnly: true, loopLinkIds })).toBe(true);
  });

  test('pipes are never hidden by the filter', () => {
    expect(keepEdgeForLoopFilter({ id: 'f1', type: 'pipeFlow' }, { loopOnly: true, loopLinkIds })).toBe(true);
  });
});
