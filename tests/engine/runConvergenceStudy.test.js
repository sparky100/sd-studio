import { describe, it, expect } from 'vitest';
import { runConvergenceStudy } from '../../src/engine/runConvergenceStudy.js';

const model = { experimentDefaults: { startTime: 0, stopTime: 10, dt: 1 } };
const run = async dt => ({
  timeAxis: [0, 5, 10],
  timeSeries: { stock: [1, 2 + dt * dt, 3 + dt * dt] },
});

describe('runConvergenceStudy', () => {
  it('runs decreasing DT and returns a report', async () => {
    const calls = [];
    const report = await runConvergenceStudy({
      model, run: async dt => { calls.push(dt); return run(dt); }, maxRuns: 5,
      comparisonOptions: { relativeTolerance: 0.02 },
    });
    expect(calls.slice(0, 3)).toEqual([1, 0.5, 0.25]);
    expect(['converged', 'inconclusive']).toContain(report.status);
  });
  it('enforces the total step budget before running', async () => {
    const report = await runConvergenceStudy({ model, run, maxTotalSteps: 2 });
    expect(report.status).toBe('inconclusive');
    expect(report.reason).toBe('step-budget');
  });
  it('supports cancellation before starting', async () => {
    const controller = new AbortController();
    controller.abort();
    const report = await runConvergenceStudy({ model, run, signal: controller.signal });
    expect(report.status).toBe('cancelled');
  });
  it('captures run errors without claiming convergence', async () => {
    const report = await runConvergenceStudy({ model, run: () => { throw new Error('bad model'); } });
    expect(report.reason).toBe('run-failed');
  });
});
