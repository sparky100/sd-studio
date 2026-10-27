import { it, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { compareConvergenceRuns } from '../../src/engine/convergenceStudy.js';

const model = {
  name: 'Time-axis alignment regression',
  stocks: [{ id: 'stock', name: 'Stock', initialEquation: '1', nonNegative: true }],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  experimentDefaults: { startTime: 0, stopTime: 1, dt: 0.2, savePer: 0.3, method: 'euler' },
};

it('rejects different physical output times instead of comparing by array index', () => {
  const coarse = buildModel(model, { dt: 0.2 }).run();
  const fine = buildModel(model, { dt: 0.1 }).run();
  expect(coarse.timeAxis).not.toEqual(fine.timeAxis);
  const comparison = compareConvergenceRuns(coarse, fine);
  expect(comparison.compared).toBe(false);
  expect(comparison.reason).toBe('axes-differ');
});
