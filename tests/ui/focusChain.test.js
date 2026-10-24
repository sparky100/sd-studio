import { describe, test, expect } from 'vitest';
import { dependencyChain } from '../../src/ui/visual-designer/focusChain.js';

// a -> b -> c -> d, plus x -> b (a side input) and d -> a (a loop back).
const edges = [
  { source: 'a', target: 'b' },
  { source: 'b', target: 'c' },
  { source: 'c', target: 'd' },
  { source: 'x', target: 'b' },
  { source: 'd', target: 'a' },
];

describe('dependencyChain (C4)', () => {
  test('a middle node gets everything that feeds it and everything it feeds, transitively', () => {
    expect([...dependencyChain(['b'], edges)].sort()).toEqual(['a', 'b', 'c', 'd', 'x']);
  });

  test('a source node gets only what it feeds', () => {
    expect([...dependencyChain(['x'], edges)].sort()).toEqual(['a', 'b', 'c', 'd', 'x']);
  });

  test('an isolated node is its own chain', () => {
    expect([...dependencyChain(['lonely'], edges)]).toEqual(['lonely']);
  });

  test('no edges and no seeds give an empty result without throwing', () => {
    expect(dependencyChain([], undefined).size).toBe(0);
  });

  test('returns a fresh set each call', () => {
    const first = dependencyChain(['b'], edges);
    first.add('zzz');
    expect(dependencyChain(['b'], edges).has('zzz')).toBe(false);
  });
});
