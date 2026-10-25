import { describe, test, expect } from 'vitest';
import { validateModel } from '../../src/engine/validator.js';
import { buildModel } from '../../src/engine/index.js';
import { flattenSubscriptedModel } from '../../src/engine/subscriptFlatten.js';

function model(overrides = {}) {
  return {
    name: 'Arrayed table functions',
    description: '',
    subscriptRanges: [{ id: 'r', name: 'Region', elements: ['East', 'West'] }],
    stocks: [], flows: [],
    auxiliaries: [{ id: 'a', name: 'effect', units: 'u', equation: 'LOOKUP(curve, driver)', subscripts: ['r'] }],
    constants: [{ id: 'c', name: 'driver', units: 'u', value: { East: 10, West: 10 }, subscripts: ['r'] }],
    tableFunctions: [{
      id: 'tf', name: 'curve', inputVariableId: null, outputUnits: 'u', interpolation: 'linear', extrapolation: 'clamp',
      xyData: [{ x: 0, y: 0 }, { x: 10, y: 10 }],
      subscripts: ['r'],
      exceptTables: {
        East: [{ x: 0, y: 0 }, { x: 10, y: 20 }],
        West: [{ x: 0, y: 0 }, { x: 10, y: 5 }],
      },
    }],
    causalLinks: [], subModels: [], referenceModes: [], evidence: [], assumptions: [], backingLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { startTime: 0, stopTime: 1, dt: 0.5, savePer: 0.5, integrationMethod: 'euler', outputVariables: ['a'] },
    ...overrides,
  };
}

describe('arrayed table functions', () => {
  test('each element reads its own curve', () => {
    const m = model();
    expect(validateModel(m).errors).toEqual([]);
    const result = buildModel(m).run();
    expect(result.timeSeries.a[0]).toEqual({ East: 20, West: 5 });
  });

  test('an element with no exception uses the base curve', () => {
    const m = model();
    delete m.tableFunctions[0].exceptTables.West;
    const result = buildModel(m).run();
    expect(result.timeSeries.a[0]).toEqual({ East: 20, West: 10 });
  });

  test('the element model expands each curve and rewrites LOOKUP', () => {
    const flat = flattenSubscriptedModel(model());
    expect(flat.unsupported).toBeUndefined();
    expect(flat.model.tableFunctions.map(t => t.name).sort()).toEqual(['curve', 'curve[East]', 'curve[West]']);
    const byName = Object.fromEntries(flat.model.auxiliaries.map(a => [a.name, a.equation]));
    expect(byName['effect[East]']).toContain('LOOKUP("curve[East]"');
    expect(byName['effect[West]']).toContain('LOOKUP("curve[West]"');
  });

  test('an exception must name a real element', () => {
    const m = model();
    m.tableFunctions[0].exceptTables.North = [{ x: 0, y: 0 }, { x: 10, y: 1 }];
    expect(validateModel(m).errors.some(e => /does not match a real element/.test(e))).toBe(true);
  });

  test('an arrayed table cannot auto-compute from an input variable', () => {
    const m = model();
    m.tableFunctions[0].inputVariableId = 'c';
    expect(validateModel(m).errors.some(e => /must be called with LOOKUP/.test(e))).toBe(true);
  });

  test('per-element curves need a declared dimension', () => {
    const m = model();
    delete m.tableFunctions[0].subscripts;
    expect(validateModel(m).errors.some(e => /no "subscripts"/.test(e))).toBe(true);
  });
});
