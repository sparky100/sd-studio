import { describe, test, expect } from 'vitest';
import { typicalGap, gapVerdict, formatGap, shapeWords, variableFitWords, overallFit } from '../../src/engine/fitSummary.js';
import { compareEmpiricalData } from '../../src/engine/compareData.js';

const cmp = (pairs, extra = {}) => ({
  points: pairs.map(([observed, simulated], i) => ({ time: i, observed, simulated })),
  ...extra,
});

describe('typicalGap', () => {
  test('is MAPE when no observation is zero', () => {
    expect(typicalGap(cmp([[10, 11], [20, 22]], { mape: 0.1, rmse: 1.58 }))).toBe(0.1);
  });
  test('falls back to RMSE over mean |observed| when some data is zero', () => {
    expect(typicalGap(cmp([[0, 1], [10, 11]], { mape: 0.05, rmse: 1 }))).toBeCloseTo(0.2);
  });
  test('null when all the data is zero', () => {
    expect(typicalGap(cmp([[0, 1]], { mape: 0, rmse: 1 }))).toBeNull();
  });
});

describe('words', () => {
  test('verdict bands', () => {
    expect(gapVerdict(0.05)).toBe('close');
    expect(gapVerdict(0.2)).toBe('fair');
    expect(gapVerdict(0.4)).toBe('far');
  });
  test('formatting', () => {
    expect(formatGap(0.004)).toBe('<1%');
    expect(formatGap(0.025)).toBe('2.5%');
    expect(formatGap(0.234)).toBe('23%');
  });
  test('R² in words', () => {
    expect(shapeWords(0.95)).toMatch(/closely/);
    expect(shapeWords(-1)).toMatch(/doesn’t follow/);
    expect(shapeWords(null)).toBeNull();
  });
  test('per variable and overall', () => {
    const c = cmp([[10, 11]], { mape: 0.1, rmse: 1, r2: 0.7, count: 1 });
    expect(variableFitWords(c)).toBe('typically 10% off · follows the general shape');
    // A far-off fit with a high R² (both curves rise) doesn't claim it "follows closely".
    expect(variableFitWords(cmp([[10, 15]], { mape: 0.5, rmse: 5, r2: 0.95, count: 1 }))).toBe('typically 50% off · roughly the right shape, but off in size or timing');
    expect(overallFit([c]).sentence).toBe('Across 1 variable, 1 data point, the model is typically 10% away from the data — a close fit.');
  });
});

describe('compareEmpiricalData', () => {
  test('skips a subscripted series rather than producing NaN metrics', () => {
    const model = {
      stocks: [{ id: 's', name: 'S', subscripts: ['r'] }], flows: [], auxiliaries: [], constants: [],
      evidence: [{ id: 'e', dataPoints: [{ time: 0, value: 1 }] }],
      backingLinks: [{ id: 'b', recordType: 'evidence', recordId: 'e', targetType: 'stock', targetId: 's' }],
    };
    expect(compareEmpiricalData(model, { timeAxis: [0], timeSeries: { s: [{ a: 1 }] } }).comparisons).toEqual([]);
  });
});
