import { it, expect } from 'vitest';
import { studyModelConvergence } from '../../src/engine/studyModelConvergence.js';

it('enforces effective horizon step budget', async () => {
  const model = { experimentDefaults: { startTime: 0, stopTime: 10, dt: 1 } };
  const report = await studyModelConvergence(model, { config: { stopTime: 100 }, maxTotalSteps: 20 });
  expect(report.reason).toBe('step-budget');
  expect(report.runs).toHaveLength(0);
});
