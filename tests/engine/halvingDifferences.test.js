import { describe, it, expect } from 'vitest';
import { halvingComparisons, halvingDifferences, formatPercentChange } from '../../src/engine/convergenceStudy.js';
import { studyModelConvergence } from '../../src/engine/studyModelConvergence.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const predatorPrey = (() => { const m = referenceModels.find(m => m.id === 'ref-predator-prey'); return { ...m, experimentDefaults: { ...m.experimentDefaults, stopTime: 200, dt: 0.05 } }; })(); // the template now ships a finer DT; this test needs the coarse one
const run = (dt, values) => ({ dt, result: { timeAxis: [0, 1, 2], timeSeries: { s: values } } });

describe('halvingDifferences', () => {
  it('retains detailed comparisons for a two-run report stopped at the budget', () => {
    const [comparison] = halvingComparisons([run(1, [0, 48, 100]), run(.5, [0, 50, 100])]);
    expect(comparison).toMatchObject({ compared: true, coarseDt: 1, fineDt: .5, worstRelative: { time: 1, maxAbsolute: 2, relativeDifference: .02 } });
    expect(comparison.variables).toBeUndefined();
  });
  it('gives the largest change at each halving as a share of the series\' largest value', () => {
    const out = halvingDifferences([run(0.5, [0, 50, 100]), run(1, [0, 48, 100])]);
    expect(out).toEqual([{ coarseDt: 1, fineDt: 0.5, compared: true, acceptable: false, variable: 's', relative: 0.02 }]);
  });

  it('works with two runs, so a study stopped at the step limit still shows what it saw', async () => {
    const { startTime = 0, stopTime, dt } = predatorPrey.experimentDefaults;
    // Room for the runs at DT and DT/2 (1 + 2 lots of steps), not DT/4.
    const maxTotalSteps = Math.ceil((stopTime - startTime) / dt) * 3;
    const report = await studyModelConvergence(predatorPrey, { maxTotalSteps });
    expect(report.reason).toBe('step-budget');
    expect(report.runs).toHaveLength(2);
    const out = halvingDifferences(report.runs);
    expect(out).toHaveLength(1);
    expect(out[0].relative).toBeGreaterThan(0.01);
  });

  it('says why a pair could not be compared', () => {
    const misaligned = { dt: 0.5, result: { timeAxis: [0, 0.5, 1], timeSeries: { s: [0, 1, 2] } } };
    expect(halvingDifferences([run(1, [0, 1, 2]), misaligned])[0]).toMatchObject({ compared: false, reason: 'axes-differ' });
  });

  it('needs two runs', () => {
    expect(halvingDifferences([run(1, [0, 1, 2])])).toEqual([]);
    expect(halvingDifferences(undefined)).toEqual([]);
  });
});

describe('formatPercentChange', () => {
  it('reads as a percentage at any size', () => {
    expect(formatPercentChange(0.025)).toBe('2.5%');
    expect(formatPercentChange(0.00012)).toBe('0.012%');
    expect(formatPercentChange(1e-9)).toBe('under 0.001%');
  });
});
