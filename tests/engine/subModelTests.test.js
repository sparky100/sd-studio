import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { declareSubModelInterface } from '../../src/engine/subModelInterface.js';
import { checkModelTests } from '../../src/engine/modelTests.js';
import {
  scopedTests, subModelStructureHash, subModelTestStatus, runSubModelTests,
  recordSubModelRun, captureSubModelTest, defaultDrivers,
} from '../../src/engine/subModelTests.js';

// ADR-042 step 2b: tests scoped to a sub-model run on its own, and the
// "tested in isolation" status computed from a structural hash.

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
    auxiliaries: [{ id: 'a_backlog', name: 'Backlog ratio', units: 'dmnl', equation: 'Orders / 100' }],
    constants: [{ id: 'c_price', name: 'Unit price', units: 'GBP/widgets', value: 5 }],
    tableFunctions: [],
    causalLinks: [],
    goals: [],
    subModels: [{ id: 'sm_demand', name: 'Demand', color: '#3498DB' }],
    graph: { nodes: {} },
    experimentDefaults: { stopTime: 10, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 0, seed: 1, stochasticTerms: false },
  };
}
const declared = () => declareSubModelInterface(shop(), 'sm_demand').model;
const runModel = m => {
  const errors = validateModel(m).errors;
  if (errors.length) throw new Error(errors.join(' | '));
  return buildModel(m, m.experimentDefaults).run();
};
const portId = (m, name) => m.auxiliaries.find(a => a.name === name).id;

function withRecordedTest(m = declared(), overrides = {}) {
  const { test } = captureSubModelTest(m, 'sm_demand', { id: 't1', variableId: 'f_order', metric: 'final', runModel, ...overrides });
  return { ...m, tests: [test] };
}

describe('captureSubModelTest', () => {
  test('records what the sub-model gives on its own, scoped, with its drivers', () => {
    const m = declared();
    const r = captureSubModelTest(m, 'sm_demand', { id: 't1', variableId: 'f_order', runModel });
    expect(r.test.subModelId).toBe('sm_demand');
    expect(r.test.expected).toBe(10); // 50 / 5, from the default driver at the constant's value
    expect(r.test.drivers[portId(m, 'Demand Unit price')]).toEqual({ kind: 'constant', value: 5 });
  });

  test('refuses a variable outside the sub-model, and a sub-model without an interface', () => {
    expect(captureSubModelTest(declared(), 'sm_demand', { variableId: 'a_backlog', runModel }).error).toMatch(/not a stock, flow or auxiliary in this sub-model/);
    expect(captureSubModelTest(shop(), 'sm_demand', { variableId: 'f_order', runModel }).error).toMatch(/declare it first/i);
  });

  test('default drivers hold constant inputs at their value and others at 0', () => {
    const m = declared();
    const d = defaultDrivers(m, 'sm_demand');
    expect(d[portId(m, 'Demand Unit price')].value).toBe(5);
    expect(d[portId(m, 'Demand Cash')].value).toBe(0);
  });
});

describe('whole-model tests skip scoped ones', () => {
  test('checkModelTests ignores a test with a subModelId', () => {
    const m = withRecordedTest();
    const full = runModel(m);
    expect(checkModelTests(m, full)).toEqual([]);
    const plain = { ...m, tests: [...m.tests, { id: 'w', variableId: 'f_order', metric: 'final', expected: 10, tolerance: 1 }] };
    expect(checkModelTests(plain, full).map(o => o.id)).toEqual(['w']);
  });
});

describe('runSubModelTests', () => {
  test('a recorded test passes on its own, and the consistency check is ok', () => {
    const m = withRecordedTest();
    const report = runSubModelTests(m, 'sm_demand', runModel);
    expect(report.summary).toMatchObject({ passed: 1, failed: 0, unevaluated: 0, total: 1 });
    expect(report.consistency.ok).toBe(true);
    expect(report.passing).toBe(true);
    expect(report.errors).toEqual([]);
  });

  test('a changed equation fails the test', () => {
    const m = withRecordedTest();
    m.flows = m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '60 / "Demand Unit price"' } : f));
    const report = runSubModelTests(m, 'sm_demand', runModel);
    expect(report.summary.failed).toBe(1);
    expect(report.outcomes[0].actual).toBe(12);
    expect(report.passing).toBe(false);
  });

  test('tests with different drivers run on separate harnesses', () => {
    const m = declared();
    const priceId = portId(m, 'Demand Unit price');
    const a = captureSubModelTest(m, 'sm_demand', { id: 'a', variableId: 'f_order', runModel });
    const b = captureSubModelTest(m, 'sm_demand', { id: 'b', variableId: 'f_order', runModel, drivers: { ...defaultDrivers(m, 'sm_demand'), [priceId]: { kind: 'constant', value: 10 } } });
    const m2 = { ...m, tests: [a.test, b.test] };
    expect(b.test.expected).toBe(5);
    const report = runSubModelTests(m2, 'sm_demand', runModel);
    expect(report.outcomes.map(o => o.passed)).toEqual([true, true]);
  });

  test('a harness that will not run leaves the test unevaluated, with the reason', () => {
    const m = withRecordedTest();
    m.tests[0].drivers = { [portId(m, 'Demand Cash')]: { kind: 'wobble' } };
    const report = runSubModelTests(m, 'sm_demand', runModel);
    expect(report.summary.unevaluated).toBe(1);
    expect(report.passing).toBe(false);
  });

  test('an incomplete interface keeps it from passing', () => {
    const m = withRecordedTest();
    m.flows = m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '50 / "Unit price"' } : f));
    const report = runSubModelTests(m, 'sm_demand', mm => {
      const errors = validateModel(mm).errors;
      if (errors.length) throw new Error('would not run');
      return buildModel(mm, mm.experimentDefaults).run();
    });
    expect(report.passing).toBe(false);
  });
});

describe('the isolation status', () => {
  test('moves from untested to passing to changed, and back when it is run again', () => {
    let m = withRecordedTest();
    expect(subModelTestStatus(m, 'sm_demand')).toMatchObject({ state: 'untested', label: 'Not yet tested in isolation' });

    m = recordSubModelRun(m, 'sm_demand', runSubModelTests(m, 'sm_demand', runModel), { testedAt: '2026-10-24T00:00:00Z' });
    expect(m.subModels[0].testedAt).toBe('2026-10-24T00:00:00Z');
    expect(subModelTestStatus(m, 'sm_demand')).toMatchObject({ state: 'passing', passed: 1, total: 1, label: 'Tested in isolation: 1/1 passing' });

    const edited = { ...m, flows: m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '60 / "Demand Unit price"' } : f)) };
    expect(subModelTestStatus(edited, 'sm_demand')).toMatchObject({ state: 'changed', label: 'Changed since last passing' });
    // A failing run at the changed hash leaves the old pass on file.
    const afterFail = recordSubModelRun(edited, 'sm_demand', runSubModelTests(edited, 'sm_demand', runModel));
    expect(afterFail.subModels[0].testedHash).toBe(m.subModels[0].testedHash);
    expect(subModelTestStatus(afterFail, 'sm_demand').state).toBe('changed');
  });

  test('a sub-model with no interface or no tests has no badge', () => {
    expect(subModelTestStatus(declared(), 'sm_demand')).toMatchObject({ state: 'none', label: null });
    expect(subModelTestStatus(shop(), 'sm_demand').label).toBeNull();
  });

  test('moving a node, rewording a description, or editing outside the sub-model is not a change', () => {
    const m = withRecordedTest();
    const hash = subModelStructureHash(m, 'sm_demand');
    const moved = { ...m, graph: { nodes: { s_orders: { x: 1, y: 2 } } }, stocks: m.stocks.map(s => (s.id === 's_orders' ? { ...s, description: 'new words' } : s)) };
    expect(subModelStructureHash(moved, 'sm_demand')).toBe(hash);
    const outside = { ...m, flows: m.flows.map(f => (f.id === 'f_ship' ? { ...f, equation: 'Orders / 3' } : f)) };
    expect(subModelStructureHash(outside, 'sm_demand')).toBe(hash);
  });

  test('a changed expected value or added test is a change', () => {
    const m = withRecordedTest();
    const hash = subModelStructureHash(m, 'sm_demand');
    expect(subModelStructureHash({ ...m, tests: [{ ...m.tests[0], expected: 11 }] }, 'sm_demand')).not.toBe(hash);
    expect(scopedTests(m, 'sm_demand')).toHaveLength(1);
  });
});
