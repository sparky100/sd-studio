import { describe, test, expect } from 'vitest';
import { assertModel, ToolError } from '../../mcp/src/tools.js';
import { extremeConditions } from '../../mcp/src/analysis.js';
import { applyEdits } from '../../mcp/src/edit.js';
import { captureSubModelTest, recordSubModelRun, runSubModelTests } from '../../src/engine/subModelTests.js';
import { buildSubModelExtremeConditionsRuns } from '../../src/engine/extremeConditions.js';
import { runBatch } from '../../src/engine/batchRun.js';
import { buildModel } from '../../src/engine/index.js';

// ADR-042 step 2c: a sub-model's own tests and extreme conditions through
// the MCP, and the engine's battery on its input ports.

function shop() {
  return {
    name: 'Shop',
    stocks: [
      { id: 's_orders', name: 'Orders', units: 'widgets', initialEquation: '2 * "Unit price"', nonNegative: false, subModelId: 'sm_demand' },
      { id: 's_cash', name: 'Cash', units: 'GBP', initialEquation: '1000', nonNegative: false },
    ],
    flows: [
      { id: 'f_order', name: 'ordering', units: 'widgets/year', equation: '50 / "Unit price"', sourceStockId: null, destStockId: 's_orders', biflow: false, subModelId: 'sm_demand' },
      { id: 'f_spend', name: 'spending', units: 'GBP/year', equation: '0.02 * Cash * Orders / (Orders + 1)', sourceStockId: 's_cash', destStockId: null, biflow: false, subModelId: 'sm_demand' },
      { id: 'f_ship', name: 'shipping', units: 'widgets/year', equation: 'Orders / 2', sourceStockId: 's_orders', destStockId: null, biflow: false },
    ],
    auxiliaries: [],
    constants: [{ id: 'c_price', name: 'Unit price', units: 'GBP/widgets', value: 5 }],
    tableFunctions: [],
    causalLinks: [],
    goals: [],
    subModels: [{ id: 'sm_demand', name: 'Demand', color: '#3498DB' }],
    graph: { nodes: {} },
    experimentDefaults: { stopTime: 10, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 0, seed: 1, stochasticTerms: false },
  };
}
const run = m => buildModel(m, {}).run();
function declaredWithTest({ record = false } = {}) {
  let { model } = applyEdits(shop(), [{ op: 'declare_interface', subModel: 'Demand' }]);
  const { test } = captureSubModelTest(model, 'sm_demand', { id: 't1', variableId: 'f_order', runModel: run });
  model = { ...model, tests: [test] };
  if (record) model = recordSubModelRun(model, 'sm_demand', runSubModelTests(model, 'sm_demand', run));
  return model;
}

describe('loop_assert_model with subModelId', () => {
  test('runs the sub-model\'s own tests on its own', async () => {
    const text = await assertModel({ model: declaredWithTest(), subModelId: 'Demand' });
    expect(text).toContain('Ran Demand on its own with its inputs driven. All 1 tests passed.');
    expect(text).toContain('✓ ordering — final value: expected 10, got 10');
    expect(text).toContain('it reproduces the full run');
    expect(text).toContain('does not make the whole model right');
  });

  test('says so when a test fails', async () => {
    const m = declaredWithTest();
    m.flows = m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '60 / "Demand Unit price"' } : f));
    const text = await assertModel({ model: m, subModelId: 'sm_demand' });
    expect(text).toContain('1 failed');
    expect(text).toContain('✗');
  });

  test('json reports the status, the tests and whether its inputs reproduce the run', async () => {
    const out = JSON.parse(await assertModel({ model: declaredWithTest({ record: true }), subModelId: 'Demand', format: 'json' }));
    expect(out).toMatchObject({ ok: true, subModel: 'Demand', passing: true, passed: 1, total: 1, inputsReproduceFullRun: true });
    expect(out.status.label).toBe('Tested in isolation: 1/1 passing');
  });

  test('a sub-model with no tests, an unknown one, and one with no interface', async () => {
    const { model } = applyEdits(shop(), [{ op: 'declare_interface', subModel: 'Demand' }]);
    expect(await assertModel({ model, subModelId: 'Demand' })).toContain('has no tests of its own yet');
    await expect(assertModel({ model, subModelId: 'Nope' })).rejects.toThrow(/no sub-model called "Nope"/);
    await expect(assertModel({ model: shop(), subModelId: 'Demand' })).rejects.toThrow(ToolError);
    await expect(assertModel({ model: shop(), subModelId: 'Demand' })).rejects.toThrow(/declare_interface/);
  });

  test('without subModelId the whole-model tests are checked and scoped ones are ignored', async () => {
    const text = await assertModel({ model: declaredWithTest() });
    expect(text).toContain('no tests yet');
  });
});

describe('loop_extreme_conditions with subModelId', () => {
  test('pushes each input port to zero and to an extreme', async () => {
    const { model } = applyEdits(shop(), [{ op: 'declare_interface', subModel: 'Demand' }]);
    const text = await extremeConditions({ model, subModelId: 'Demand' }, '.');
    expect(text).toContain('Extreme conditions for Demand on its own');
    expect(text).toContain('Demand Unit price');
    expect(text).toContain('zero (0)');
    expect(text).toContain('extreme (50)'); // 10 x 5
    // Unit price at zero divides by zero in "ordering": a finding, reported.
    expect(text).toMatch(/did not run|blew up|ran cleanly/);
    expect(text).toContain('does not test the whole model');
  });

  test('json gives the cases', async () => {
    const { model } = applyEdits(shop(), [{ op: 'declare_interface', subModel: 'Demand' }]);
    const out = JSON.parse(await extremeConditions({ model, subModelId: 'Demand', format: 'json' }, '.'));
    expect(out.subModel).toBe('Demand');
    expect(out.cases).toHaveLength(4);
    expect(out.cases.map(c => c.input).sort()).toEqual(['Demand Cash', 'Demand Cash', 'Demand Unit price', 'Demand Unit price']);
  });

  test('an undeclared sub-model is a tool error', async () => {
    await expect(extremeConditions({ model: shop(), subModelId: 'Demand' }, '.')).rejects.toThrow(/declare_interface/);
  });
});

describe('buildSubModelExtremeConditionsRuns', () => {
  test('one pair of runs per input port, holding the others at their base drivers', () => {
    const { model } = applyEdits(shop(), [{ op: 'declare_interface', subModel: 'Demand' }]);
    const built = buildSubModelExtremeConditionsRuns(model, 'sm_demand', {}, null);
    expect(built.runs).toHaveLength(4);
    const priceExtreme = built.runs.find(r => r.label.startsWith('Demand Unit price') && r.label.includes('extreme'));
    expect(priceExtreme.modelJson.auxiliaries.find(a => a.name === 'Demand Unit price').equation).toBe('50');
    expect(priceExtreme.modelJson.auxiliaries.find(a => a.name === 'Demand Cash').equation).toBe('0');
    const results = runBatch(built.runs);
    expect(results.some(r => r.error)).toBe(true); // price = 0 divides by zero
  });

  test('no harness for a sub-model without an interface', () => {
    expect(buildSubModelExtremeConditionsRuns(shop(), 'sm_demand', {}, null).ok).toBe(false);
  });
});
