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
  it('handles long time series without spreading into function arguments', () => {
    const axis = Array.from({ length: 150000 }, (_, i) => i);
    const values = axis.map(i => Math.sin(i / 100));
    const r = result(values, axis);
    const comparison = compareConvergenceRuns(r, r);
    expect(comparison.compared).toBe(true);
    expect(comparison.acceptable).toBe(true);
  });
  it('does not ignore series present only in the finer run', () => {
    const a = result([1, 2, 3]);
    const b = { ...result([1, 2, 3]), timeSeries: { stock: [1, 2, 3], extra: [1, 2, 3] } };
    const comparison = compareConvergenceRuns(a, b);
    expect(comparison.acceptable).toBe(false);
    expect(comparison.missing).toContain('extra');
  });
  it('requires every variable to improve under refinement', () => {
    const make = (x, y) => ({
      timeAxis: [0, 1],
      timeSeries: { x: [0, x], y: [0, y] },
    });
    const runs = [
      { dt: 1, result: make(100, 100) },
      { dt: 0.5, result: make(100.5, 100.00001) },
      { dt: 0.25, result: make(100.501, 100.0002) },
    ];
    expect(evaluateConvergenceStudy(runs).status).toBe('not-converged');
  });
  it('supports subscripted variables', () => {
    const a = { timeAxis: [0, 1], timeSeries: { stock: [{ north: 1, south: 2 }, { north: 2, south: 3 }] } };
    expect(compareConvergenceRuns(a, a).variables.map(v => v.variable)).toEqual(['stock[north]', 'stock[south]']);
  });
});
