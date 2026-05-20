import { describe, test, expect } from 'vitest';
import { detectLoops } from '../../src/engine/loops.js';

function model(causalLinks, stocks = [], flows = [], auxiliaries = []) {
  return { stocks, flows, auxiliaries, constants: [], causalLinks };
}

describe('detectLoops', () => {
  test('simple two-node cycle with positive link → Reinforcing', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length).toBeGreaterThan(0);
    expect(balancing.length).toBe(0);
  });

  test('simple two-node cycle with negative link → Balancing', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '-' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(balancing.length).toBeGreaterThan(0);
  });

  test('three-node cycle with two negatives → Reinforcing (even count)', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '-' },
      { id: 'c2', fromId: 'b', toId: 'c', polarity: '-' },
      { id: 'c3', fromId: 'c', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    const { reinforcing } = detectLoops(m);
    expect(reinforcing.length).toBeGreaterThan(0);
  });

  test('three-node cycle with one negative → Balancing', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'c', polarity: '-' },
      { id: 'c3', fromId: 'c', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    const { balancing } = detectLoops(m);
    expect(balancing.length).toBeGreaterThan(0);
  });

  test('no cycles → both arrays empty', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length).toBe(0);
    expect(balancing.length).toBe(0);
  });
});
