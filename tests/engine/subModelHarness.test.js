import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { declareSubModelInterface } from '../../src/engine/subModelInterface.js';
import { buildSubModelHarness, checkHarnessAgainstRun, recordedDrivers, driverEquation } from '../../src/engine/subModelHarness.js';

// ADR-042 step 2a: a declared sub-model lifted out as a standalone model.
//
// "Demand" reads two outside variables, one of its flows drains an outside
// stock (a cloud in the harness), and an outside flow ("shipping") drains
// its Orders stock (a flow port the harness leaves open unless driven).

function demandModel(integrationMethod = 'euler') {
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
    causalLinks: [
      { id: 'cl1', fromId: 'c_price', toId: 'f_order', polarity: '-', delay: 'none', confidence: 1 },
      { id: 'cl2', fromId: 's_orders', toId: 'a_backlog', polarity: '+', delay: 'none', confidence: 1 },
    ],
    goals: [],
    subModels: [{ id: 'sm_demand', name: 'Demand', color: '#3498DB', headlineVariableId: 's_orders' }],
    graph: { nodes: {} },
    experimentDefaults: { stopTime: 10, dt: 0.25, integrationMethod, warmupPeriod: 0, seed: 1, stochasticTerms: false },
  };
}
const declared = method => declareSubModelInterface(demandModel(method), 'sm_demand').model;
const run = m => {
  const errors = validateModel(m).errors;
  if (errors.length) throw new Error(errors.join(' | '));
  return buildModel(m, m.experimentDefaults).run();
};
const portId = (m, name) => m.auxiliaries.find(a => a.name === name).id;

describe('buildSubModelHarness', () => {
  test('an open or unknown sub-model has nothing to build', () => {
    expect(buildSubModelHarness(demandModel(), 'sm_demand').reason).toBe('not-declared');
    expect(buildSubModelHarness(declared(), 'nope').reason).toBe('unknown-sub-model');
  });

  test('lifts only the members, puts clouds at outside stocks, and runs', () => {
    const m = declared();
    const h = buildSubModelHarness(m, 'sm_demand', {
      [portId(m, 'Demand Unit price')]: { kind: 'constant', value: 5 },
      [portId(m, 'Demand Cash')]: { kind: 'constant', value: 1000 },
    });
    expect(h.ok).toBe(true);
    expect(h.model.stocks.map(s => s.name)).toEqual(['Orders']);
    expect(h.model.flows.map(f => f.name).sort()).toEqual(['ordering', 'spending']);
    expect(h.model.flows.find(f => f.name === 'spending').sourceStockId).toBeNull();
    expect(h.model.auxiliaries.map(a => a.name).sort()).toEqual(['Demand Cash', 'Demand Unit price']);
    expect(h.model.subModels).toEqual([]);
    expect(h.defaulted).toEqual([]);
    expect(h.unbound).toEqual([]);
    expect(h.openFlowPorts).toEqual(['Orders']);
    const series = run(h.model).timeSeries;
    expect(series[portId(m, 'Demand Cash')].every(v => v === 1000)).toBe(true);
    expect(Object.keys(h.model).includes('interface')).toBe(false);
  });

  test('ports with no driver are held at 0 and listed', () => {
    const m = declared();
    const h = buildSubModelHarness(m, 'sm_demand', { [portId(m, 'Demand Cash')]: { kind: 'constant', value: 10 } });
    expect(h.defaulted).toEqual(['Demand Unit price']);
    expect(h.model.auxiliaries.find(a => a.name === 'Demand Unit price').equation).toBe('0');
  });

  test('step, ramp, pulse and expression drivers become equations', () => {
    expect(driverEquation({ kind: 'step', height: 5, time: 2 })).toBe('STEP(5, 2)');
    expect(driverEquation({ kind: 'ramp', slope: 1, start: 0, end: 4 })).toBe('RAMP(1, 0, 4)');
    expect(driverEquation({ kind: 'pulse', height: 3, start: 1, width: 2 })).toBe('PULSE(3, 1, 2)');
    expect(driverEquation({ kind: 'expression', equation: '5 + TIME' })).toBe('5 + TIME');
    expect(() => driverEquation({ kind: 'constant', value: 'x' })).toThrow(/must be a number/);
    expect(() => driverEquation({ kind: 'wobble' })).toThrow(/Unknown driver kind/);
    const m = declared();
    const cashId = portId(m, 'Demand Cash');
    const h = buildSubModelHarness(m, 'sm_demand', {
      [portId(m, 'Demand Unit price')]: { kind: 'constant', value: 5 },
      [cashId]: { kind: 'step', height: 100, time: 4 },
    });
    const cash = run(h.model).timeSeries[cashId];
    expect(cash[0]).toBe(0);
    expect(cash[cash.length - 1]).toBe(100);
  });

  test('a ramp driver stops rising at its end', () => {
    const m = declared();
    const cashId = portId(m, 'Demand Cash');
    const h = buildSubModelHarness(m, 'sm_demand', {
      [portId(m, 'Demand Unit price')]: { kind: 'constant', value: 5 },
      [cashId]: { kind: 'ramp', slope: 10, start: 0, end: 4 },
    });
    const result = run(h.model);
    const cash = result.timeSeries[cashId];
    const at = t => cash[result.timeAxis.findIndex(x => Math.abs(x - t) < 1e-9)];
    expect(at(2)).toBeCloseTo(20);
    expect(at(4)).toBeCloseTo(40);
    expect(at(10)).toBeCloseTo(40);
  });

  test('a driver on an outside flow adds it back, with a cloud at the outside end', () => {
    const m = declared();
    const h = buildSubModelHarness(m, 'sm_demand', { f_ship: { kind: 'constant', value: 3 } });
    expect(h.openFlowPorts).toEqual([]);
    const ship = h.model.flows.find(f => f.id === 'f_ship');
    expect(ship.sourceStockId).toBe('s_orders');
    expect(ship.destStockId).toBeNull();
    expect(ship.equation).toBe('3');
  });

  test('the original model is not changed', () => {
    const m = declared();
    const before = JSON.stringify(m);
    buildSubModelHarness(m, 'sm_demand', { [portId(m, 'Demand Cash')]: { kind: 'recorded', series: [{ time: 0, value: 1 }] } });
    expect(JSON.stringify(m)).toBe(before);
  });

  test('a member that still reads an outside variable is reported as unbound', () => {
    const m = declared();
    m.flows = m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '50 / "Unit price"' } : f));
    const h = buildSubModelHarness(m, 'sm_demand');
    expect(h.unbound).toEqual(['Unit price']);
  });

  test('table functions the members use come along', () => {
    const m = declared();
    m.tableFunctions = [{ id: 'tf1', name: 'Effect', inputVariableId: null, outputUnits: 'dmnl', interpolation: 'linear', xyData: [{ x: 0, y: 1 }, { x: 10, y: 2 }] }];
    m.flows = m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '50 * LOOKUP(Effect, Orders) / "Demand Unit price"' } : f));
    const h = buildSubModelHarness(m, 'sm_demand');
    expect(h.model.tableFunctions.map(t => t.name)).toEqual(['Effect']);
  });
});

describe('the recorded-input consistency check', () => {
  const runModel = m => run(m);

  test('under Euler, the sub-model driven by what its ports saw reproduces the run exactly', () => {
    const m = declared('euler');
    // The outside "shipping" flow is recorded too, so Orders matches.
    const r = checkHarnessAgainstRun(m, 'sm_demand', runModel);
    expect(r.mismatches).toEqual([]);
    expect(r.unbound).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.tolerance).toBe(1e-9);
  });

  test('under RK4 it holds to a tolerance', () => {
    const r = checkHarnessAgainstRun(declared('rk4'), 'sm_demand', runModel);
    expect(r.tolerance).toBe(1e-3);
    expect(r.mismatches).toEqual([]);
    expect(r.ok).toBe(true);
  });

  test('an incomplete interface shows up as a mismatch or unbound variable', () => {
    const m = declared('euler');
    // The inside flow reads the outside constant directly: not through a port.
    m.flows = m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '50 / "Unit price"' } : f));
    const r = checkHarnessAgainstRun(m, 'sm_demand', mm => {
      const errors = validateModel(mm).errors;
      return errors.length ? { timeSeries: {}, timeAxis: [] } : buildModel(mm, mm.experimentDefaults).run();
    });
    expect(r.ok).toBe(false);
    expect(r.unbound).toEqual(['Unit price']);
  });

  test('recordedDrivers captures input ports and outside flows that move a member stock', () => {
    const m = declared();
    const { drivers, skipped } = recordedDrivers(m, 'sm_demand', run(m));
    expect(Object.keys(drivers).sort()).toEqual([portId(m, 'Demand Cash'), portId(m, 'Demand Unit price'), 'f_ship'].sort());
    expect(skipped).toEqual([]);
    expect(drivers[portId(m, 'Demand Unit price')].series.every(p => p.value === 5)).toBe(true);
  });
});

describe('the consistency check is not vacuous', () => {
  test('leaving an outside flow undriven makes the stock it moves differ', () => {
    const m = declared('euler');
    const full = run(m);
    const { drivers } = recordedDrivers(m, 'sm_demand', full);
    delete drivers.f_ship;
    const h = buildSubModelHarness(m, 'sm_demand', drivers);
    expect(h.openFlowPorts).toEqual(['Orders']);
    const alone = run(h.model).timeSeries.s_orders;
    expect(alone[alone.length - 1]).not.toBeCloseTo(full.timeSeries.s_orders[alone.length - 1], 3);
  });
});
