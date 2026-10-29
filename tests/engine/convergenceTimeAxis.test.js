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

for (const integrationMethod of ['euler', 'rk4']) {
  it(`${integrationMethod}: weekly refinements share axes and calendar boundary values`, () => {
    const calendarModel = {
      ...model,
      auxiliaries: [{ id: 'stage', name: 'stage', equation: 'IF_THEN_ELSE(TIME >= 0.5, 1, 0)' }],
    };
    const configs = { integrationMethod, stopTime: 5, savePer: 1 / 52, outputVariables: ['stock', 'stage'] };
    const coarse = buildModel(calendarModel, { ...configs, dt: 1 / 208 }).run();
    const fine = buildModel(calendarModel, { ...configs, dt: 1 / 416 }).run();
    expect(coarse.timeAxis).toEqual(fine.timeAxis);
    expect(fine.timeAxis.at(-1)).toBe(5);
    expect(fine.timeAxis[26]).toBe(0.5);
    expect(coarse.timeSeries.stage[26]).toBe(1);
    expect(fine.timeSeries.stage[26]).toBe(1);
    expect(compareConvergenceRuns(coarse, fine).acceptable).toBe(true);
  });

  it(`${integrationMethod}: a nonzero origin does not accumulate clock error`, () => {
    const result = buildModel(model, {
      integrationMethod, startTime: 2026.75, stopTime: 2031.75,
      dt: 1 / 416, savePer: 1 / 52,
    }).run();
    expect(result.timeAxis).toEqual(Array.from({ length: 261 }, (_, i) => 2026.75 + i / 52));
  });
}
