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

import { canLogSpace, logspace, valueAt, distributionSummary, histogram } from '../../src/ui/execute/sweepTable.js';
describe('spacing', () => {
  test('log spacing multiplies evenly and keeps the ends exact', () => {
    expect(logspace(1, 1000, 4)).toEqual([1, expect.closeTo(10, 9), expect.closeTo(100, 9), 1000]);
    expect(canLogSpace(0.1, 5)).toBe(true);
    expect(canLogSpace(0, 5)).toBe(false);
    expect(canLogSpace(-1, 5)).toBe(false);
  });
});
describe('valueAt', () => {
  const result = { timeAxis: [0, 5, 10], timeSeries: { s: [1, 2, 3], p: [{ a: 1 }, { a: 4 }, { a: 9 }] } };
  test('end of run by default, nearest step when a time is given', () => {
    expect(valueAt(result, 's', null, '')).toBe(3);
    expect(valueAt(result, 's', null, '4')).toBe(2);
    expect(valueAt(result, 's', null, 0)).toBe(1);
    expect(valueAt(result, 'p', 'a', '6')).toBe(4);
    expect(valueAt(result, 'missing', null, '')).toBeNull();
  });
});
describe('distribution', () => {
  test('percentiles, mean and bins', () => {
    const s = distributionSummary([1, 2, 3, 4, 5]);
    expect(s).toMatchObject({ n: 5, min: 1, p50: 3, max: 5, mean: 3 });
    expect(distributionSummary([])).toBeNull();
    const h = histogram([1, 2, 3, 4, 10], 3);
    expect(h.map(b => b.count)).toEqual([3, 1, 1]);
    expect(histogram([2, 2], 5)).toEqual([{ from: 2, to: 2, count: 2 }]);
  });
});
