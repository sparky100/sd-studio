import { describe, expect, it } from 'vitest';
import { compareConvergenceRuns, evaluateConvergenceStudy } from '../../src/engine/convergenceStudy.js';

const result = (values, axis = [0, 1, 2]) => ({ timeAxis: axis, timeSeries: { stock: values } });

describe('convergence study', () => {
  it('rejects unmatched axes rather than comparing indices', () => {
    expect(compareConvergenceRuns(result([1, 2, 3]), result([1, 2, 3], [0, 1.1, 2])).reason).toBe('axes-differ');
  });
  it('uses a scale-aware absolute plus relative tolerance', () => {
    const comparison = compareConvergenceRuns(result([0, 0, 0]), result([0, 1e-10, 0]));
    expect(comparison.acceptable).toBe(true);
  });
  it('rejects non-finite series', () => {
    expect(compareConvergenceRuns(result([1, NaN, 3]), result([1, 2, 3])).reason).toBe('non-finite');
  });
  it('requires at least three resolutions', () => {
    expect(evaluateConvergenceStudy([{ dt: 1, result: result([1, 2, 3]) }]).status).toBe('inconclusive');
  });
  it('recognizes decreasing differences and recommends only tested DT', () => {
    const runs = [
      { dt: 1, result: result([0, 10, 20]) },
      { dt: 0.5, result: result([0, 10.05, 20.05]) },
      { dt: 0.25, result: result([0, 10.051, 20.051]) },
    ];
    const report = evaluateConvergenceStudy(runs);
    expect(report.status).toBe('converged');
    expect(report.recommendedDt).toBe(0.5);
  });
  it('does not claim convergence when refinement gets worse', () => {
    const runs = [
      { dt: 1, result: result([0, 10, 20]) },
      { dt: 0.5, result: result([0, 10.001, 20]) },
      { dt: 0.25, result: result([0, 10.1, 20]) },
    ];
    expect(evaluateConvergenceStudy(runs).status).toBe('not-converged');
  });
  it('supports subscripted variables', () => {
    const a = { timeAxis: [0, 1], timeSeries: { stock: [{ north: 1, south: 2 }, { north: 2, south: 3 }] } };
    expect(compareConvergenceRuns(a, a).variables.map(v => v.variable)).toEqual(['stock[north]', 'stock[south]']);
  });
});
