import { test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';

// ADR-024: sub-models (subModels/subModelId/graph.subModelLayout) are
// purely organizational/canvas concerns — the engine must never read them,
// mirroring the same "zero engine impact" invariant ADR-007 established for
// sectors. Proven directly rather than by inspection: run the SAME model
// twice, once with sub-model fields populated and once with them stripped
// entirely, and assert bit-identical output. Same style of invariant-proof
// as determinism.test.js's seed-reproducibility guarantee.
function baseModelJson() {
  return {
    stocks: [
      { id: 's1', name: 'Population', units: 'people', initialEquation: '1000', nonNegative: false },
      { id: 's2', name: 'Resources', units: 'units', initialEquation: '500', nonNegative: false },
    ],
    flows: [
      { id: 'f1', name: 'growth', units: 'people/year', equation: '0.05 * Population', sourceStockId: null, destStockId: 's1', biflow: false },
      { id: 'f2', name: 'consumption', units: 'units/year', equation: '0.1 * Resources', sourceStockId: 's2', destStockId: null, biflow: false },
    ],
    auxiliaries: [{ id: 'a1', name: 'rate', units: 'unitless', equation: '0.05' }],
    constants: [{ id: 'c1', name: 'k', units: 'unitless', value: 2 }],
    tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { stopTime: 20, dt: 0.5, integrationMethod: 'rk4', warmupPeriod: 0, seed: 1, stochasticTerms: false, outputVariables: ['s1', 's2'] },
  };
}

function withSubModels(modelJson) {
  return {
    ...modelJson,
    subModels: [{ id: 'sm1', name: 'Production', color: '#3498DB', headlineVariableId: 's1' }],
    stocks: modelJson.stocks.map(s => s.id === 's1' ? { ...s, subModelId: 'sm1' } : s),
    auxiliaries: modelJson.auxiliaries.map(a => ({ ...a, subModelId: 'sm1' })),
    graph: {
      nodes: { s1: { x: 0, y: 0 }, s2: { x: 200, y: 0 }, a1: { x: 100, y: 100 }, f1: { x: 0, y: 200 }, f2: { x: 200, y: 200 }, c1: { x: 300, y: 100 } },
      subModelLayout: { sm1: { collapsed: true } },
    },
  };
}

test('a model with subModels/subModelId/graph.subModelLayout populated produces bit-identical output to the same model with those fields stripped', () => {
  const plain = baseModelJson();
  const decorated = withSubModels(plain);

  const rPlain = buildModel(plain, plain.experimentDefaults).run();
  const rDecorated = buildModel(decorated, decorated.experimentDefaults).run();

  expect(rDecorated.timeSeries).toEqual(rPlain.timeSeries);
  expect(rDecorated.timeAxis).toEqual(rPlain.timeAxis);
});

test('validateModel on the decorated model produces the same errors as the plain model (sub-model fields are cosmetic-only)', () => {
  const plain = baseModelJson();
  const decorated = withSubModels(plain);

  const vPlain = buildModel(plain, plain.experimentDefaults).validate();
  const vDecorated = buildModel(decorated, decorated.experimentDefaults).validate();

  expect(vDecorated.errors).toEqual(vPlain.errors);
});
