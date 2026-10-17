// The "Fit to Data Walkthrough" template's notes promise specific results
// (≈52% off at first; calibration finds ≈0.0040 and ≈0.20; ≈2% after).
// This keeps the notes truthful if the engine, fit or calibration change.
import { describe, test, expect } from 'vitest';
import { referenceModels } from '../../src/data/referenceModels.js';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { compareEmpiricalData } from '../../src/engine/compareData.js';
import { calibrateModel } from '../../src/engine/calibrate.js';
import { overallFit } from '../../src/engine/fitSummary.js';
import { applyOverrides } from '../../src/engine/applyOverrides.js';

const template = referenceModels.find(m => m.id === 'ref-fit-to-data-walkthrough');

describe('Fit to Data Walkthrough template', () => {
  test('is valid with no warnings, and its data is attached to customers', () => {
    const { errors, warnings } = validateModel(template);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(template.backingLinks[0]).toMatchObject({ recordId: 'ev-quarterly-sales', targetId: 'customers' });
  });

  test('starts far from the data, as step 2 says', () => {
    const fit = overallFit(compareEmpiricalData(template, buildModel(template).run()).comparisons);
    expect(fit.verdict).toBe('far');
    expect(fit.gap).toBeGreaterThan(0.45);
    expect(fit.gap).toBeLessThan(0.6);
  });

  test('calibrating the two rates recovers ≈0.0040 and ≈0.20 and a close fit, as steps 3–4 say', async () => {
    const specs = template.constants.filter(c => c.id !== 'market_size').map(c => ({ id: c.id, min: c.min, max: c.max }));
    const outcome = await calibrateModel(template, specs, { ...template.experimentDefaults }, { maxEvaluations: 500, restarts: 3, seed: 42 });
    expect(outcome.bestParams.advertising_effect).toBeCloseTo(0.004, 3);
    expect(outcome.bestParams.word_of_mouth).toBeCloseTo(0.2, 1);
    const { model: fitted } = applyOverrides(template, outcome.bestParams);
    const fit = overallFit(compareEmpiricalData(fitted, buildModel(fitted).run()).comparisons);
    expect(fit.verdict).toBe('close');
    expect(fit.gap).toBeLessThan(0.03);
  }, 60000);
});
