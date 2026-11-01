import { describe, test, expect } from 'vitest';
import { compareConvergenceRuns } from '../../src/engine/convergenceStudy.js';
import { stockComparison } from '../../src/engine/studyModelConvergence.js';

const run = (series, axis) => ({ timeAxis: axis, timeSeries: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, v.map(x => x)])) });

describe('stock-only convergence', () => {
  const axis = [0, 1, 2];
  const coarse = run({ room: [18, 19, 20], heat: [0, 3, 0] }, axis);
  const fine = run({ room: [18, 19, 20], heat: [3, 0, 3] }, axis);

  test('without a filter, a chattering flow makes the runs disagree', () => {
    expect(compareConvergenceRuns(coarse, fine).acceptable).toBe(false);
  });

  test('with the stocks as the filter, the same runs converge', () => {
    const result = compareConvergenceRuns(coarse, fine, { include: id => id === 'room' });
    expect(result.compared).toBe(true);
    expect(result.acceptable).toBe(true);
    expect(result.variables.map(v => v.variable)).toEqual(['room']);
  });

  test('stockComparison filters to the model stocks, and leaves a stockless model unfiltered', () => {
    expect(stockComparison({ stocks: [{ id: 'room' }] }).include('room')).toBe(true);
    expect(stockComparison({ stocks: [{ id: 'room' }] }).include('heat')).toBe(false);
    expect(stockComparison({ stocks: [] }).include).toBeNull();
  });
});
