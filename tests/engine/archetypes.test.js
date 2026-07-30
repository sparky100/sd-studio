import { describe, test, expect } from 'vitest';
import { detectArchetypeHints } from '../../src/engine/archetypes.js';

function model(causalLinks, stocks) {
  return { stocks, flows: [], auxiliaries: [], constants: [], causalLinks };
}

const stocksABCD = [
  { id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }, { id: 'd', name: 'D' },
];

describe('detectArchetypeHints', () => {
  test('empty model produces no hints and does not throw', () => {
    expect(detectArchetypeHints(model([], []))).toEqual([]);
  });

  test('handles a null/undefined model without throwing', () => {
    expect(() => detectArchetypeHints(null)).not.toThrow();
    expect(() => detectArchetypeHints(undefined)).not.toThrow();
  });

  test('two independent loops with no shared variable produce no hints', () => {
    const m = model([
      { id: 'cl1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'cl2', fromId: 'b', toId: 'a', polarity: '+' },
      { id: 'cl3', fromId: 'c', toId: 'd', polarity: '+' },
      { id: 'cl4', fromId: 'd', toId: 'c', polarity: '+' },
    ], stocksABCD);
    expect(detectArchetypeHints(m)).toEqual([]);
  });

  test('two balancing loops sharing a variable → Shifting the Burden', () => {
    const m = model([
      { id: 'cl1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'cl2', fromId: 'b', toId: 'a', polarity: '-' }, // B loop 1: a-b
      { id: 'cl3', fromId: 'a', toId: 'c', polarity: '+' },
      { id: 'cl4', fromId: 'c', toId: 'a', polarity: '-' }, // B loop 2: a-c
    ], stocksABCD);
    const hints = detectArchetypeHints(m);
    expect(hints).toHaveLength(1);
    expect(hints[0].archetypeName).toBe('Shifting the Burden');
    expect(hints[0].loopIds).toHaveLength(2);
  });

  test('one reinforcing + one balancing loop sharing a variable → Fixes that Fail / Limits to Growth', () => {
    const m = model([
      { id: 'cl1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'cl2', fromId: 'b', toId: 'a', polarity: '+' }, // R loop: a-b
      { id: 'cl3', fromId: 'a', toId: 'c', polarity: '+' },
      { id: 'cl4', fromId: 'c', toId: 'a', polarity: '-' }, // B loop: a-c
    ], stocksABCD);
    const hints = detectArchetypeHints(m);
    expect(hints).toHaveLength(1);
    expect(hints[0].archetypeName).toBe('Fixes that Fail / Limits to Growth');
  });

  test('two reinforcing loops sharing a variable → Success to the Successful / Escalation', () => {
    const m = model([
      { id: 'cl1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'cl2', fromId: 'b', toId: 'a', polarity: '+' }, // R loop 1: a-b
      { id: 'cl3', fromId: 'a', toId: 'c', polarity: '+' },
      { id: 'cl4', fromId: 'c', toId: 'a', polarity: '+' }, // R loop 2: a-c
    ], stocksABCD);
    const hints = detectArchetypeHints(m);
    expect(hints).toHaveLength(1);
    expect(hints[0].archetypeName).toBe('Success to the Successful / Escalation');
  });

  test('three reinforcing loops converging on one variable → single Tragedy of the Commons hint, no redundant pairwise hints', () => {
    const m = model([
      { id: 'cl1', fromId: 'a', toId: 'b', polarity: '+' }, { id: 'cl2', fromId: 'b', toId: 'a', polarity: '+' },
      { id: 'cl3', fromId: 'a', toId: 'c', polarity: '+' }, { id: 'cl4', fromId: 'c', toId: 'a', polarity: '+' },
      { id: 'cl5', fromId: 'a', toId: 'd', polarity: '+' }, { id: 'cl6', fromId: 'd', toId: 'a', polarity: '+' },
    ], stocksABCD);
    const hints = detectArchetypeHints(m);
    expect(hints).toHaveLength(1);
    expect(hints[0].archetypeName).toBe('Tragedy of the Commons');
    expect(hints[0].loopIds).toHaveLength(3);
  });

  test('every hint is phrased as something to check, not an assertion', () => {
    const m = model([
      { id: 'cl1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'cl2', fromId: 'b', toId: 'a', polarity: '-' },
      { id: 'cl3', fromId: 'a', toId: 'c', polarity: '+' },
      { id: 'cl4', fromId: 'c', toId: 'a', polarity: '-' },
    ], stocksABCD);
    const hints = detectArchetypeHints(m);
    expect(hints[0].hint.toLowerCase()).toContain('worth checking');
  });
});
