import { describe, test, expect } from 'vitest';
import { validateModel } from '../../src/engine/validator.js';
import { buildModel } from '../../src/engine/index.js';

// A model can be cyclic when read variable by variable and acyclic when read
// element by element. East's A depends on West's B, and East's B depends on
// West's A; both West values are fixed. The whole-variable dependency graph
// has A <-> B, but no element feeds itself.
function crossElement() {
  return {
    name: 'Cross-element feed',
    description: '',
    subscriptRanges: [{ id: 'r', name: 'Region', elements: ['East', 'West'] }],
    stocks: [], flows: [], constants: [], tableFunctions: [],
    auxiliaries: [
      { id: 'a', name: 'a', units: '1', equation: '0', subscripts: ['r'], exceptEquations: { East: 'b[West] + 1', West: '1' } },
      { id: 'b', name: 'b', units: '1', equation: '0', subscripts: ['r'], exceptEquations: { East: 'a[West] + 1', West: '1' } },
    ],
    causalLinks: [], subModels: [], referenceModes: [], evidence: [], assumptions: [], backingLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { startTime: 0, stopTime: 1, dt: 0.5, savePer: 0.5, integrationMethod: 'euler', timeUnit: 'year', outputVariables: ['a', 'b'] },
  };
}

describe('cross-element dependencies', () => {
  test('an element-acyclic model validates and runs', () => {
    const m = crossElement();
    expect(validateModel(m).errors).toEqual([]);
    const result = buildModel(m).run();
    expect(result.timeSeries.a[0]).toMatchObject({ East: 2, West: 1 });
    expect(result.timeSeries.b[0]).toMatchObject({ East: 2, West: 1 });
  });

  test('a true element-level cycle is still refused', () => {
    const m = crossElement();
    m.auxiliaries[0].exceptEquations = { East: 'b[East] + 1', West: '1' };
    m.auxiliaries[1].exceptEquations = { East: 'a[East] + 1', West: '1' };
    const errors = validateModel(m).errors;
    expect(errors.some(e => /Circular dependency/.test(e))).toBe(true);
  });

  test('a scalar cycle is still refused', () => {
    const m = crossElement();
    m.subscriptRanges = [];
    m.auxiliaries = [
      { id: 'a', name: 'a', units: '1', equation: 'b + 1' },
      { id: 'b', name: 'b', units: '1', equation: 'a + 1' },
    ];
    const errors = validateModel(m).errors;
    expect(errors.some(e => /Circular dependency/.test(e))).toBe(true);
  });
});
