import { describe, test, expect } from 'vitest';
import { baseRunIndex, changeFromBase } from '../../src/ui/execute/sweepTable.js';

describe('baseRunIndex', () => {
  test('finds the swept value equal to the base, or -1', () => {
    expect(baseRunIndex([0.5, 1, 1.5], 1)).toBe(1);
    expect(baseRunIndex([0.1 + 0.2, 1], 0.3)).toBe(0);
    expect(baseRunIndex([2, 3], 1)).toBe(-1);
    expect(baseRunIndex([2, 3], NaN)).toBe(-1);
  });
});

describe('changeFromBase', () => {
  test('signed difference with a percentage', () => {
    expect(changeFromBase(130, 100)).toBe('+30 (+30%)');
    expect(changeFromBase(80, 100)).toBe('−20 (−20%)');
    expect(changeFromBase(203e9, 100e9)).toBe('+103B (+103%)');
  });
  test('same, zero base, and missing values', () => {
    expect(changeFromBase(100, 100)).toBe('same');
    expect(changeFromBase(100.01, 100)).toBe('same');
    expect(changeFromBase(5, 0)).toBe('+5');
    expect(changeFromBase(NaN, 1)).toBe('—');
  });
});

import { behaviourChanges } from '../../src/ui/execute/sweepTable.js';
describe('behaviourChanges', () => {
  test('names each neighbouring pair whose shape differs', () => {
    const rows = [
      { label: 'a', shape: 'rises' }, { label: 'b', shape: 'rises' },
      { label: 'c', shape: 'rises, then falls' }, { label: 'd', shape: '—' }, { label: 'e', shape: 'rises, then falls' },
    ];
    const c = behaviourChanges(rows);
    expect(c.length).toBe(1);
    expect(c[0].from.label).toBe('b');
    expect(c[0].to.label).toBe('c');
    expect(behaviourChanges([])).toEqual([]);
  });
});
