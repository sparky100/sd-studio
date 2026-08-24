import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { modelJsonToXmile, xmileToModelJson } from '../../src/engine/xmile.js';

// 3D (FN-23 + FN-01): INITIAL TIME (nonzero start) and SAVEPER (output
// save interval decoupled from DT).

const defaults = { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false };

function run(model, config = {}) {
  return buildModel({
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { ...defaults },
    ...model,
  }, { ...defaults, ...config }).run();
}

describe('FN-23 — INITIAL TIME (startTime)', () => {
  test('the TIME axis runs [startTime, stopTime]', () => {
    const r = run({}, { startTime: 2020, stopTime: 2025 });
    expect(r.timeAxis[0]).toBe(2020);
    expect(r.timeAxis.at(-1)).toBe(2025);
    expect(r.timeAxis).toHaveLength(6);
  });

  test('TIME in equations sees the real start — STEP timing keeps its absolute meaning', () => {
    const r = run({
      auxiliaries: [{ id: 'a1', name: 'policy', units: '', equation: 'STEP(5, 2023)' }],
    }, { startTime: 2020, stopTime: 2025, outputVariables: ['a1'] });
    expect(r.timeSeries['a1']).toEqual([0, 0, 0, 5, 5, 5]);
  });

  test('stock initials evaluate at TIME = startTime', () => {
    const r = run({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: 'TIME', nonNegative: false }],
      flows: [],
    }, { startTime: 7, stopTime: 10, outputVariables: ['s1'] });
    expect(r.timeSeries['s1'][0]).toBe(7);
  });

  test('warmup is relative to the start of the run', () => {
    const r = run({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'in', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
    }, { startTime: 100, stopTime: 110, warmupPeriod: 3, outputVariables: ['s1'] });
    expect(r.timeAxis[0]).toBeGreaterThanOrEqual(103);
  });

  test('integration itself is unchanged — decay from a nonzero start matches the closed form', () => {
    const r = run({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '100', nonNegative: false }],
      flows: [{ id: 'f1', name: 'out', units: '', equation: '0.1 * S', sourceStockId: 's1', destStockId: null, biflow: false }],
    }, { startTime: 2000, stopTime: 2020, dt: 0.1, integrationMethod: 'rk4', outputVariables: ['s1'] });
    const expected = 100 * Math.exp(-2); // 20 elapsed years at 10%/yr
    expect(Math.abs(r.timeSeries['s1'].at(-1) - expected) / expected).toBeLessThan(0.005);
  });

  test('startTime >= stopTime throws a clear error', () => {
    expect(() => run({}, { startTime: 10, stopTime: 10 })).toThrow(/less than stop time/);
  });

  test('meta reports startTime', () => {
    const r = run({}, { startTime: 5, stopTime: 10 });
    expect(r.meta.startTime).toBe(5);
  });
});

describe('FN-01 — SAVEPER (save interval)', () => {
  const growth = () => ({
    stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
    flows: [{ id: 'f1', name: 'in', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
  });

  test('savePer = 4·DT records a quarter of the points, endpoints exact', () => {
    const r = run(growth(), { stopTime: 20, dt: 0.5, savePer: 2, outputVariables: ['s1'] });
    // 40 integration steps; recorded every 4th step + final: t = 0,2,...,20.
    expect(r.timeAxis).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
    expect(r.timeSeries['s1'].at(-1)).toBeCloseTo(20, 10);
    expect(r.meta.stepsRecorded).toBe(11);
    expect(r.meta.stepsTotal).toBe(40); // integration still ran every DT step
  });

  test('savePer omitted records every DT step — exactly the pre-3D behaviour', () => {
    const r = run(growth(), { stopTime: 5, dt: 0.5, outputVariables: ['s1'] });
    expect(r.timeAxis).toHaveLength(11);
    expect(r.meta.savePer).toBe(0.5);
  });

  test('the final step is always recorded even when the cadence does not land on it', () => {
    const r = run(growth(), { stopTime: 5, dt: 1, savePer: 2, outputVariables: ['s1'] });
    expect(r.timeAxis).toEqual([0, 2, 4, 5]); // 5 is off-cadence but recorded
  });

  test('recorded values are the true integrated values, not resampled', () => {
    const dense = run(growth(), { stopTime: 10, dt: 0.25, outputVariables: ['s1'] });
    const sparse = run(growth(), { stopTime: 10, dt: 0.25, savePer: 1, outputVariables: ['s1'] });
    for (let i = 0; i < sparse.timeAxis.length; i++) {
      const denseIdx = dense.timeAxis.indexOf(sparse.timeAxis[i]);
      expect(sparse.timeSeries['s1'][i]).toBe(dense.timeSeries['s1'][denseIdx]);
    }
  });

  test('a non-positive savePer throws', () => {
    expect(() => run(growth(), { savePer: 0 })).toThrow(/SAVEPER/);
  });
});

describe('validator — startTime/savePer checks (3D)', () => {
  function m(edPatch) {
    return {
      stocks: [{ id: 's1', name: 'S', units: 'u', initialEquation: '1', nonNegative: false }],
      flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 100, dt: 0.25, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, ...edPatch },
    };
  }

  test('startTime >= stopTime is an error', () => {
    const { errors } = validateModel(m({ startTime: 100 }));
    expect(errors.some(e => e.includes('start time') && e.includes('less than stop time'))).toBe(true);
  });

  test('a valid nonzero startTime passes', () => {
    const { errors } = validateModel(m({ startTime: 2020, stopTime: 2050 }));
    expect(errors).toHaveLength(0);
  });

  test('savePer not a whole multiple of DT is an error', () => {
    const { errors } = validateModel(m({ savePer: 0.3 }));
    expect(errors.some(e => e.includes('whole multiple of DT'))).toBe(true);
  });

  test('savePer that is a whole multiple of DT passes', () => {
    const { errors } = validateModel(m({ savePer: 1 }));
    expect(errors).toHaveLength(0);
  });
});

describe('XMILE — sim_specs start/savestep round-trip (3D)', () => {
  test('start and savestep survive export → import', () => {
    const model = {
      name: 'Timed', description: '',
      stocks: [{ id: 's1', name: 'S', units: 'u', initialEquation: '1', nonNegative: false }],
      flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      graph: { nodes: {}, edges: [] },
      experimentDefaults: { stopTime: 2050, dt: 0.25, startTime: 2020, savePer: 1, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false },
    };
    const xml = modelJsonToXmile(model);
    expect(xml).toContain('<start>2020</start>');
    expect(xml).toContain('<savestep>1</savestep>');
    const { model: back } = xmileToModelJson(xml);
    expect(back.experimentDefaults.startTime).toBe(2020);
    expect(back.experimentDefaults.savePer).toBe(1);
    expect(back.experimentDefaults.stopTime).toBe(2050);
  });

  test('an import with no start/savestep defaults to 0 / unset, as before', () => {
    const model = {
      name: 'Plain', description: '',
      stocks: [{ id: 's1', name: 'S', units: 'u', initialEquation: '1', nonNegative: false }],
      flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      graph: { nodes: {}, edges: [] },
      experimentDefaults: { stopTime: 100, dt: 0.25, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false },
    };
    const { model: back } = xmileToModelJson(modelJsonToXmile(model));
    expect(back.experimentDefaults.startTime).toBe(0);
    expect(back.experimentDefaults.savePer).toBeUndefined();
  });
});

// 3F (FN-07): extrapolation mode round-trips through XMILE's native gf
// type="extrapolate" (kept in this file's XMILE describe-family since it
// shares the export/import fixtures).
describe('XMILE — gf extrapolate round-trip (3F)', () => {
  test('a linear-extrapolation table exports as type="extrapolate" and imports back', () => {
    const model = {
      name: 'Curvy', description: '',
      stocks: [], flows: [],
      auxiliaries: [{ id: 'a1', name: 'driver', units: '', equation: 'TIME' }],
      constants: [],
      tableFunctions: [{ id: 'tf1', name: 'curve', inputVariableId: 'a1', outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear', extrapolation: 'linear', description: '' }],
      causalLinks: [], goals: [], graph: { nodes: {}, edges: [] },
      experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false },
    };
    const xml = modelJsonToXmile(model);
    expect(xml).toContain('type="extrapolate"');
    const { model: back } = xmileToModelJson(xml);
    const tf1 = back.tableFunctions.find(x => x.name === 'curve');
    expect(tf1.interpolation).toBe('linear');
    expect(tf1.extrapolation).toBe('linear');
  });

  test('a plain clamping table still exports as continuous with no extrapolation field on re-import', () => {
    const model = {
      name: 'Plain2', description: '',
      stocks: [], flows: [],
      auxiliaries: [{ id: 'a1', name: 'driver', units: '', equation: 'TIME' }],
      constants: [],
      tableFunctions: [{ id: 'tf1', name: 'curve', inputVariableId: 'a1', outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear', description: '' }],
      causalLinks: [], goals: [], graph: { nodes: {}, edges: [] },
      experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false },
    };
    const xml = modelJsonToXmile(model);
    expect(xml).toContain('type="continuous"');
    const { model: back } = xmileToModelJson(xml);
    expect(back.tableFunctions.find(x => x.name === 'curve').extrapolation).toBeUndefined();
  });
});
