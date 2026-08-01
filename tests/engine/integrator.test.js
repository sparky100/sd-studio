import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { topologicalSort } from '../../src/engine/integrator.js';

function expGrowthModel(integrationMethod, dt, stopTime) {
  return buildModel({
    stocks: [{ id: 's1', name: 'S', units: 'units', initialEquation: '1', nonNegative: false }],
    flows: [{ id: 'f1', name: 'growth', units: 'units/time', equation: '0.1 * S', sourceStockId: null, destStockId: 's1', biflow: false }],
    auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { stopTime, dt, integrationMethod, warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
  }, { stopTime, dt, integrationMethod, outputVariables: ['s1'] });
}

describe('Integrator — exponential growth', () => {
  test('Euler: S(10) ≈ e^1 within 3%', () => {
    const m = expGrowthModel('euler', 0.25, 10);
    const result = m.run();
    const last = result.timeSeries['s1'].at(-1);
    const expected = Math.E;
    expect(Math.abs(last - expected) / expected).toBeLessThan(0.03);
  });

  test('RK4: S(10) ≈ e^1 within 0.5%', () => {
    const m = expGrowthModel('rk4', 0.1, 10);
    const result = m.run();
    const last = result.timeSeries['s1'].at(-1);
    expect(Math.abs(last - Math.E) / Math.E).toBeLessThan(0.005);
  });
});

describe('Integrator — exponential decay (RK4)', () => {
  test('S(20) ≈ 100*e^(-2) within 0.5%', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: 'units', initialEquation: '100', nonNegative: false }],
      flows: [{ id: 'f1', name: 'outflow', units: 'units/time', equation: '0.1 * S', sourceStockId: 's1', destStockId: null, biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 20, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 20, dt: 0.1, integrationMethod: 'rk4', outputVariables: ['s1'] });
    const result = m.run();
    const last = result.timeSeries['s1'].at(-1);
    const expected = 100 * Math.exp(-2);
    expect(Math.abs(last - expected) / expected).toBeLessThan(0.005);
  });
});

describe('Integrator — warmup exclusion', () => {
  test('timeSeries first entry is at warmupPeriod, not 0', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 5, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 5, outputVariables: ['s1'] });
    const result = m.run();
    expect(result.timeAxis[0]).toBeGreaterThanOrEqual(5);
  });
});

describe('Integrator — nonNegative clamp', () => {
  test('stock with nonNegative=true never goes below 0', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '10', nonNegative: true }],
      flows: [{ id: 'f1', name: 'outflow', units: '', equation: '20', sourceStockId: 's1', destStockId: null, biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 5, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 5, dt: 0.25, integrationMethod: 'euler', outputVariables: ['s1'] });
    const result = m.run();
    for (const v of result.timeSeries['s1']) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe('topologicalSort', () => {
  test('detects circular dependency', () => {
    const auxs = [
      { id: 'a1', name: 'A', equation: 'B' },
      { id: 'a2', name: 'B', equation: 'A' },
    ];
    expect(() => topologicalSort(auxs, [], [])).toThrow(/[Cc]ircular/);
  });

  test('returns correct order for linear dependency', () => {
    const auxs = [
      { id: 'a2', name: 'B', equation: 'A' },
      { id: 'a1', name: 'A', equation: '1' },
    ];
    const order = topologicalSort(auxs, [], []);
    expect(order.indexOf('a1')).toBeLessThan(order.indexOf('a2'));
  });

  test('does not throw when aux references a stock or table function name', () => {
    // Regression: topologicalSort previously passed only aux/flow/constant
    // names to parseEquation, so an aux referencing a stock or table function
    // by name would throw "Unknown variable" and silently drop all deps.
    const auxs = [
      { id: 'a2', name: 'C', equation: 'B + Population' },
      { id: 'a1', name: 'B', equation: '1' },
    ];
    const stocks = [{ id: 's1', name: 'Population', units: '', initialEquation: '100', nonNegative: false }];
    const order = topologicalSort(auxs, [], [], stocks, []);
    expect(order.indexOf('a1')).toBeLessThan(order.indexOf('a2'));
  });

  // Regression guard for the reported bug: flows previously had no
  // dependency ordering at all (evaluated in raw declaration order), so a
  // flow referencing another flow only worked by coincidence of array order.
  test('a flow can reference another flow, ordered correctly regardless of declaration order', () => {
    const flows = [
      { id: 'f1', name: 'B', equation: 'A' }, // declared first, but depends on A
      { id: 'f2', name: 'A', equation: '1' },
    ];
    const order = topologicalSort([], flows, []);
    expect(order.indexOf('f2')).toBeLessThan(order.indexOf('f1'));
  });

  test('an auxiliary can reference a flow', () => {
    const auxs = [{ id: 'a1', name: 'doubled_rate', equation: 'rate * 2' }];
    const flows = [{ id: 'f1', name: 'rate', equation: '5' }];
    const order = topologicalSort(auxs, flows, []);
    expect(order.indexOf('f1')).toBeLessThan(order.indexOf('a1'));
  });

  test('a flow can reference an auxiliary', () => {
    const auxs = [{ id: 'a1', name: 'multiplier', equation: '2' }];
    const flows = [{ id: 'f1', name: 'rate', equation: 'multiplier * 5' }];
    const order = topologicalSort(auxs, flows, []);
    expect(order.indexOf('a1')).toBeLessThan(order.indexOf('f1'));
  });

  // Regression guard for the table-function ordering risk found while
  // investigating: a bare (non-LOOKUP) reference to a table function's name
  // must be ordered after the table function's own input variable, and
  // before anything (aux or flow) that references it.
  test('a table function referenced by bare name is ordered after its input and before its dependents', () => {
    const tableFunctions = [{ id: 'tf1', name: 'curve', inputVariableId: 'a1', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' }];
    const auxs = [
      { id: 'a1', name: 'input_val', equation: '0.5' },
      { id: 'a2', name: 'from_aux', equation: 'curve * 2' },
    ];
    const flows = [{ id: 'f1', name: 'from_flow', equation: 'curve * 3' }];
    const order = topologicalSort(auxs, flows, [], [], tableFunctions);
    expect(order.indexOf('a1')).toBeLessThan(order.indexOf('tf1'));
    expect(order.indexOf('tf1')).toBeLessThan(order.indexOf('a2'));
    expect(order.indexOf('tf1')).toBeLessThan(order.indexOf('f1'));
  });

  test('a cycle spanning a flow and an auxiliary is detected', () => {
    const auxs = [{ id: 'a1', name: 'X', equation: 'Y' }];
    const flows = [{ id: 'f1', name: 'Y', equation: 'X' }];
    expect(() => topologicalSort(auxs, flows, [])).toThrow(/[Cc]ircular/);
  });
});

describe('Integrator — flow referencing another flow (regression: forward-reference evaluation order)', () => {
  test('a flow declared before another flow it references evaluates correctly, not "not found in scope"', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [
        // Declared BEFORE 'source_rate', which it references -- this exact
        // ordering is what triggered "Variable 'disposal' not found in
        // scope" in the reported model before this fix.
        { id: 'f1', name: 'net_inflow', units: '', equation: 'source_rate * 2', sourceStockId: null, destStockId: 's1', biflow: false },
        { id: 'f2', name: 'source_rate', units: '', equation: '5', sourceStockId: null, destStockId: null, biflow: false },
      ],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 10, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] });
    const result = m.run();
    // net_inflow = source_rate * 2 = 10/step, constant -> Euler is exact for
    // a constant rate: S(10) = 10 steps * 1 dt * 10/step = 100.
    expect(result.timeSeries['s1'].at(-1)).toBeCloseTo(100, 6);
  });
});

describe('Integrator — table function referenced by bare name (not LOOKUP)', () => {
  test('a flow referencing a table function bare name resolves correctly regardless of declaration order', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      // 'rate' (a flow) references 'curve' (a table function) by bare name,
      // not via LOOKUP(...) -- this only worked before this fix because
      // table functions happened to run before flows in a fixed slot; now
      // it works because the dependency graph places curve before rate.
      flows: [{ id: 'f1', name: 'rate', units: '', equation: 'curve * 10', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [{ id: 'a1', name: 'x_input', units: '', equation: '1' }],
      constants: [], causalLinks: [], goals: [],
      tableFunctions: [{ id: 'tf1', name: 'curve', inputVariableId: 'a1', outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 0.5 }, { x: 2, y: 1 }], interpolation: 'linear' }],
      experimentDefaults: { stopTime: 5, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 5, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] });
    const result = m.run();
    // x_input=1 -> curve(1)=0.5 (exact breakpoint) -> rate = 0.5*10 = 5/step -> S(5) = 25.
    expect(result.timeSeries['s1'].at(-1)).toBeCloseTo(25, 6);
  });
});
