import { it, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { compareConvergenceRuns } from '../../src/engine/convergenceStudy.js';

const model = {
  name: 'Time-axis alignment regression',
  stocks: [{ id: 'stock', name: 'Stock', initialEquation: '1', nonNegative: true }],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  experimentDefaults: { startTime: 0, stopTime: 1, dt: 0.25, savePer: 0.5, method: 'euler' },
};

it('compares matching physical timestamps for valid DT refinements', () => {
  const coarse = buildModel(model, { dt: 0.25 }).run();
  const fine = buildModel(model, { dt: 0.125 }).run();
  expect(coarse.timeAxis).toEqual([0, 0.5, 1]);
  expect(fine.timeAxis).toEqual([0, 0.5, 1]);
  const comparison = compareConvergenceRuns(coarse, fine);
  expect(comparison.compared).toBe(true);
  expect(comparison.acceptable).toBe(true);
});
