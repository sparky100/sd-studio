import { describe, it, expect } from 'vitest';
import { compareConvergenceRuns, evaluateConvergenceStudy } from '../../src/engine/convergenceStudy.js';

// y' = -y, y(0) = 1, exact solution y(t) = exp(-t).
const axis = [0, 0.5, 1];
function integrate(dt, method) {
  const steps = Math.round(1 / dt);
  let y = 1;
  const values = [y];
  for (let i = 1; i <= steps; i++) {
    if (method === 'euler') y *= 1 - dt;
    else {
      const k1 = -y;
      const k2 = -(y + dt * k1 / 2);
      const k3 = -(y + dt * k2 / 2);
      const k4 = -(y + dt * k3);
      y += dt * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
    }
    if (i === steps / 2 || i === steps) values.push(y);
  }
  return { timeAxis: axis, timeSeries: { stock: values } };
}
const error = result => Math.abs(result.timeSeries.stock[2] - Math.exp(-1));

describe('analytic convergence: exponential decay', () => {
  it('Euler global error decreases approximately by half when DT halves', () => {
    const runs = [0.25, 0.125, 0.0625].map(dt => integrate(dt, 'euler'));
    expect(error(runs[1])).toBeLessThan(error(runs[0]) * 0.6);
    expect(error(runs[2])).toBeLessThan(error(runs[1]) * 0.6);
    expect(compareConvergenceRuns(runs[0], runs[1]).compared).toBe(true);
  });

  it('RK4 global error decreases rapidly when DT halves', () => {
    const runs = [0.25, 0.125, 0.0625].map(dt => integrate(dt, 'rk4'));
    expect(error(runs[1])).toBeLessThan(error(runs[0]) * 0.1);
    expect(error(runs[2])).toBeLessThan(error(runs[1]) * 0.1);
    expect(compareConvergenceRuns(runs[0], runs[1]).compared).toBe(true);
  });

  it('does not claim Euler convergence under a strict tolerance', () => {
    const runs = [0.25, 0.125, 0.0625].map((dt) => ({ dt, result: integrate(dt, 'euler') }));
    const report = evaluateConvergenceStudy(runs, { relativeTolerance: 1e-5, absoluteTolerance: 1e-10 });
    expect(report.status).toBe('not-converged');
    expect(report.recommendedDt).toBeNull();
  });
});
