import { describe, test, expect } from 'vitest';
import { validateModel } from '../../src/engine/validator.js';
import { buildModel } from '../../src/engine/index.js';
import { normalizeSubModels } from '../../src/engine/modelNormalize.js';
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
        // A subscripted variable records one { element: value } object per
        // step; every element must still be finite.
        for (const row of vals) {
          const numbers = row && typeof row === 'object' ? Object.values(row) : [row];
          expect(numbers.length).toBeGreaterThan(0);
          for (const v of numbers) expect(Number.isFinite(v)).toBe(true);
        }
      }
    });
  }
});

describe('Every template explains how it works', () => {
  for (const model of referenceModels) {
    test(`${model.name}: notes describe the structure and feedback`, () => {
      expect(typeof model.notes).toBe('string');
      expect(model.notes.length).toBeGreaterThan(400);
      expect(model.notes.toLowerCase()).toMatch(/balancing|reinforcing/);
    });

    test(`${model.name}: variables named in the notes exist in the model`, () => {
      const known = new Set();
      for (const key of ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']) {
        for (const v of model[key] || []) { known.add(v.id); known.add(v.name); }
      }
      // A data series named on an evidence record is read with DATA(name).
      for (const e of model.evidence || []) if (e.seriesName) known.add(e.seriesName);
      // Bold identifiers with an underscore are variable names, not prose.
      const named = [...model.notes.matchAll(/\*\*([A-Za-z0-9_]+)\*\*/g)]
        .map(m => m[1]).filter(n => n.includes('_'));
      for (const n of named) expect(known.has(n), `${n} is not a variable`).toBe(true);
    });
  }
});

describe('Population Collapse template notes', () => {
  test('the notes field is populated and explains how the model works', () => {
    const model = referenceModels.find(m => m.id === 'ref-population-collapse');
    expect(typeof model.notes).toBe('string');
    expect(model.notes.length).toBeGreaterThan(200);
    // The notes must be more than filler — they should describe both the
    // mechanism (feedback structure) and the calibration rationale.
    expect(model.notes.toLowerCase()).toMatch(/feedback|balancing|reinforcing/);
    expect(model.notes.toLowerCase()).toMatch(/calibrat/);
  });

  test('notes survives the template-to-model creation path (normalizeSubModels)', () => {
    const model = referenceModels.find(m => m.id === 'ref-population-collapse');
    const normalized = normalizeSubModels({ ...model });
    expect(normalized.notes).toBe(model.notes);
  });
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
