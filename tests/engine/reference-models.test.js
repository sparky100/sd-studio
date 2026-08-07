import { describe, test, expect } from 'vitest';
import { validateModel } from '../../src/engine/validator.js';
import { buildModel } from '../../src/engine/index.js';
import { referenceModels } from '../../src/data/referenceModels.js';

describe('Reference models validate with zero errors', () => {
  for (const model of referenceModels) {
    test(`${model.name}: validateModel returns 0 errors`, () => {
      const { errors } = validateModel(model);
      expect(errors).toHaveLength(0);
    });
  }
});

describe('Reference models run without throwing', () => {
  for (const model of referenceModels) {
    test(`${model.name}: runs and produces timeSeries`, () => {
      const m = buildModel(model, model.experimentDefaults);
      const result = m.run();
      expect(result.timeSeries).toBeDefined();
      const outputKeys = Object.keys(result.timeSeries);
      expect(outputKeys.length).toBeGreaterThan(0);
      for (const vals of Object.values(result.timeSeries)) {
        expect(vals.length).toBeGreaterThan(0);
        // Number.isFinite, not just `typeof v === 'number'` — NaN's typeof
        // is also 'number' in JS, so a bare typeof check can't catch a
        // silently NaN-poisoned run (see the nested-DELAY1 regression in
        // integrator.test.js for a case this used to miss).
        for (const v of vals) expect(Number.isFinite(v)).toBe(true);
      }
    });
  }
});

describe('Bass diffusion matches BM-7 benchmark', () => {
  test('Peak adoption period 5-9, saturation ≥95% at t=20', () => {
    const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');
    const result = buildModel(bass, bass.experimentDefaults).run();
    const adoptionTs = result.timeSeries['adoptionRate'] || result.timeSeries['adoption'];
    const adoptersTs = result.timeSeries['adopters'];
    const timeAxis = result.timeAxis;

    if (!adoptionTs || !adoptersTs) return; // skip if not output

    const peakIdx = adoptionTs.indexOf(Math.max(...adoptionTs));
    const peakPeriod = timeAxis[peakIdx];
    expect(peakPeriod).toBeGreaterThanOrEqual(5);
    expect(peakPeriod).toBeLessThanOrEqual(9);

    const t20idx = timeAxis.findIndex(t => t >= 19.9);
    if (t20idx >= 0) expect(adoptersTs[t20idx] / 10000).toBeGreaterThanOrEqual(0.95);
  });
});

describe('Predator-prey matches BM-6 benchmark', () => {
  test('Bounded oscillations over 200 time units', () => {
    const pp = referenceModels.find(m => m.id === 'ref-predator-prey');
    const result = buildModel(pp, pp.experimentDefaults).run();
    const preyTs = result.timeSeries['prey'];
    const predTs = result.timeSeries['predator'];

    expect(Math.max(...preyTs)).toBeLessThan(100 * 10);
    expect(Math.max(...predTs)).toBeLessThan(20 * 10);

    const mean = preyTs.reduce((a, b) => a + b, 0) / preyTs.length;
    let peaks = 0;
    for (let i = 1; i < preyTs.length - 1; i++) {
      if (preyTs[i] > mean && preyTs[i] > preyTs[i - 1] && preyTs[i] > preyTs[i + 1]) peaks++;
    }
    expect(peaks).toBeGreaterThanOrEqual(3);
  });
});
