import { describe, test, expect } from 'vitest';
import { causalLinkIdsOnLoops, keepEdgeForLoopFilter } from '../../src/ui/visual-designer/loopEdgeFilter.js';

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
