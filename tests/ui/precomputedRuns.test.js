import { describe, it, expect } from 'vitest';
import { publishedRuns, publishedConfig, publishedFingerprint, PUBLISHED_SEED } from '../../src/ui/published/precomputedRuns.js';

const model = {
  name: 'Tiny',
  experimentDefaults: { dt: 0.25, stopTime: 5, timeUnit: 'years', integrationMethod: 'euler' },
  stocks: [{ id: 's1', name: 'Stock', initialEquation: '10', units: 'units' }],
  flows: [],
  auxiliaries: [],
  constants: [{ id: 'c1', name: 'Rate', value: 2, units: '' }],
};
const cases = [
  { id: 'sc1', name: 'High rate', overrides: { c1: 4 } },
  { id: 'sc2', name: 'Low rate', overrides: { c1: 1 } },
];

describe('publishedConfig', () => {
  it('uses the model step and the published seed when the model has none', () => {
    const c = publishedConfig(model);
    expect(c.dt).toBe(0.25);
    expect(c.seed).toBe(PUBLISHED_SEED);
  });

  it('keeps the model seed when it has one', () => {
    expect(publishedConfig({ ...model, experimentDefaults: { ...model.experimentDefaults, seed: 7 } }).seed).toBe(7);
  });
});

describe('publishedRuns', () => {
  it('makes the baseline first, then one run per case, keyed for storage', () => {
    const runs = publishedRuns(model, cases);
    expect(runs.map(r => r.key)).toEqual(['baseline', 'sc1', 'sc2']);
    expect(runs.map(r => r.label)).toEqual(['Baseline', 'High rate', 'Low rate']);
  });

  it('applies each case’s overrides to its own copy of the model only', () => {
    const runs = publishedRuns(model, cases);
    expect(runs[1].modelJson.constants.find(c => c.id === 'c1').value).toBe(4);
    expect(runs[2].modelJson.constants.find(c => c.id === 'c1').value).toBe(1);
    expect(runs[0].modelJson.constants.find(c => c.id === 'c1').value).toBe(2);
    expect(model.constants[0].value).toBe(2);
  });
});

describe('publishedFingerprint', () => {
  it('is the same for the same model and cases, however they were loaded', async () => {
    const a = await publishedFingerprint(model, cases);
    const b = await publishedFingerprint(JSON.parse(JSON.stringify(model)), JSON.parse(JSON.stringify(cases)));
    expect(a).toBe(b);
  });

  it('changes when the model, a case or the step changes', async () => {
    const a = await publishedFingerprint(model, cases);
    expect(await publishedFingerprint({ ...model, constants: [{ ...model.constants[0], value: 3 }] }, cases)).not.toBe(a);
    expect(await publishedFingerprint(model, [cases[0], { ...cases[1], overrides: { c1: 0.5 } }])).not.toBe(a);
    expect(await publishedFingerprint({ ...model, experimentDefaults: { ...model.experimentDefaults, dt: 0.125 } }, cases)).not.toBe(a);
  });
});

describe('a stored run reads back as the run it was made from', () => {
  it('survives the gzip round trip unchanged', async () => {
    const { runModel } = await import('../../src/engine/integrator.js');
    const { gzipJson, gunzipJson } = await import('../../src/ui/published/precomputed.js');
    const [baseline] = publishedRuns(model, cases);
    const result = runModel(baseline.modelJson, { ...baseline.config, outputVariables: ['s1'] });
    expect(result.timeAxis.length).toBeGreaterThan(1);
    expect(await gunzipJson(await gzipJson(result))).toEqual(result);
  });
});
