import { describe, it, expect } from 'vitest';
import { studyModelConvergence } from '../../src/engine/studyModelConvergence.js';

const model = {
  name: 'Convergence smoke model',
  stocks: [{ id: 'stock', name: 'Population', initialEquation: '100', nonNegative: true }],
  flows: [],
  auxiliaries: [],
  constants: [],
  tableFunctions: [],
  causalLinks: [],
  experimentDefaults: { startTime: 0, stopTime: 10, dt: 1, savePer: 1, method: 'euler' },
};

describe('studyModelConvergence engine adapter', () => {
  it('runs actual engine at successively smaller DT without changing model settings', async () => {
    const original = JSON.stringify(model);
    const progress = [];
    const report = await studyModelConvergence(model, {
      maxRuns: 3,
      onProgress: event => progress.push(event),
    });
    expect(progress.map(p => p.dt)).toEqual([1, 0.5, 0.25]);
    expect(report.status).toBe('converged');
    expect(JSON.stringify(model)).toBe(original);
  });
  it('uses effective stopTime for step budget', async () => {
    const report = await studyModelConvergence(model, {
      config: { stopTime: 100 },
      maxTotalSteps: 20,
    });
    expect(report.reason).toBe('step-budget');
    expect(report.runs).toHaveLength(0);
  });
});
