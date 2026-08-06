import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { topologicalSort, runModel } from '../../src/engine/integrator.js';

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

describe('Integrator — INITIAL()', () => {
  function initialModel(integrationMethod, dt, stopTime) {
    return buildModel({
      stocks: [{ id: 's1', name: 'S', units: 'units', initialEquation: '100', nonNegative: false }],
      flows: [{ id: 'f1', name: 'growth', units: 'units/time', equation: '0.1 * S', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [{ id: 'a1', name: 'baseline', units: 'units', equation: 'INITIAL(S)' }],
      constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime, dt, integrationMethod, warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1', 'a1'] },
    }, { stopTime, dt, integrationMethod, outputVariables: ['s1', 'a1'] });
  }

  test('Euler: baseline stays at S(0) for the whole run even though S keeps growing', () => {
    const m = initialModel('euler', 0.5, 10);
    const result = m.run();
    expect(result.timeSeries['s1'].at(-1)).toBeGreaterThan(100); // S actually grew
    for (const v of result.timeSeries['a1']) expect(v).toBe(100);
  });

  test('RK4: baseline is captured exactly once (not re-captured on a k2/k3/k4 sub-stage), stays at S(0) for the whole run', () => {
    const m = initialModel('rk4', 0.1, 10);
    const result = m.run();
    expect(result.timeSeries['s1'].at(-1)).toBeGreaterThan(100);
    for (const v of result.timeSeries['a1']) expect(v).toBe(100);
  });

  test('a second INITIAL() user (a different variable) captures its own independent value', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '100', nonNegative: false }],
      flows: [{ id: 'f1', name: 'growth', units: '', equation: '0.1 * S', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [
        { id: 'a1', name: 'baseline', units: '', equation: 'INITIAL(S)' },
        { id: 'a2', name: 'doubled_baseline', units: '', equation: 'INITIAL(S * 2)' },
      ],
      constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 5, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['a1', 'a2'] },
    }, { stopTime: 5, dt: 0.5, integrationMethod: 'euler', outputVariables: ['a1', 'a2'] });
    const result = m.run();
    expect(result.timeSeries['a1'][0]).toBe(100);
    expect(result.timeSeries['a2'][0]).toBe(200);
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

  // Regression: LOOKUP(tableName, x)'s first argument names a table
  // function but does NOT read its auto-computed scope value — LOOKUP
  // interpolates the table's static xyData directly using the explicit x,
  // unlike a bare reference to that same name. Treating the LOOKUP argument
  // as an ordinary dependency edge could manufacture a false cycle out of a
  // model with no real one.
  test('a LOOKUP(...) call does not create a spurious dependency edge on its table function (would falsely appear circular)', () => {
    // Real order: A -> B -> TF (A doesn't need TF's own computed value; TF
    // needs B; B needs A). Treating LOOKUP's first argument like a normal
    // reference would add a spurious A -> TF edge, which combined with the
    // real TF -> B and B -> A edges reads exactly like a cycle.
    const tableFunctions = [{ id: 'tf1', name: 'TF', inputVariableId: 'b1', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' }];
    const auxs = [
      { id: 'a1', name: 'A', equation: 'LOOKUP(TF, 5)' },
      { id: 'b1', name: 'B', equation: 'A * 2' },
    ];
    let order;
    expect(() => { order = topologicalSort(auxs, [], [], [], tableFunctions); }).not.toThrow();
    expect(order.indexOf('a1')).toBeLessThan(order.indexOf('b1')); // B needs A
    expect(order.indexOf('b1')).toBeLessThan(order.indexOf('tf1')); // TF needs B
  });

  test("LOOKUP's x argument (the second one) still creates a real dependency edge", () => {
    // Only the first (table-name) argument is exempt — the second argument
    // is an ordinary expression and must still be ordered normally.
    const tableFunctions = [{ id: 'tf1', name: 'TF', inputVariableId: null, xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' }];
    const auxs = [
      { id: 'a1', name: 'A', equation: '0.5' },
      { id: 'b1', name: 'B', equation: 'LOOKUP(TF, A)' },
    ];
    const order = topologicalSort(auxs, [], [], [], tableFunctions);
    expect(order.indexOf('a1')).toBeLessThan(order.indexOf('b1')); // B needs A's value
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

describe('Integrator — DATE with a Start Date but no calendar time unit fails loudly, not silently', () => {
  // Regression: wholeDayCountForTime returns null when timeUnit has no
  // calendar meaning (e.g. 'unitless', the model's default), even with a
  // startDate set. Before this fix, buildScope assigned that null straight
  // to scope.DATE, and evaluateEquation's Number(null) === 0 turned any
  // DATE reference into a silent, wrong 0 for every timestep — no error, no
  // warning, just a wrong simulation result. The validator's E12 check is
  // the primary guard (see validator.test.js), but this is what protects a
  // model that reaches the engine some other way.
  test('buildModel(...).run() refuses this configuration up front (validation runs before the engine ever sees it)', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'rate', units: '', equation: 'DATE + 1', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: {
        stopTime: 2, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false,
        outputVariables: ['s1'], startDate: '2026-01-01', timeUnit: 'unitless',
      },
    }, { stopTime: 2, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] });
    expect(() => m.run()).toThrow(/Time unit.*isn't a calendar unit/);
  });

  test('a DATE reference works correctly once a calendar time unit is also set', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'rate', units: '', equation: 'DATE', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: {
        stopTime: 2, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false,
        outputVariables: ['s1'], startDate: '2026-01-01', timeUnit: 'days',
      },
    }, { stopTime: 2, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] });
    expect(() => m.run()).not.toThrow();
    // Euler: S(1) = S(0) + rate(t=0)*dt = 0 + DATE(0)*1 = 0. S(2) = S(1) + rate(t=1)*dt = 0 + DATE(1)*1 = 1.
    expect(m.run().timeSeries['s1'].at(-1)).toBeCloseTo(1, 6);
  });

  // Calls runModel directly (bypassing buildModel's validation gate) to
  // exercise the engine's own defense-in-depth for a model that reaches it
  // some other way — the validator (previous test) is the primary guard,
  // this is the backstop.
  test("runModel itself throws 'not found in scope' for DATE rather than silently using 0, even with validation bypassed", () => {
    const model = {
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'rate', units: '', equation: 'DATE + 1', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    };
    const config = {
      stopTime: 2, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'],
      startDate: '2026-01-01', timeUnit: 'unitless',
    };
    expect(() => runModel(model, config)).toThrow(/DATE.*not found in scope/);
  });
});

describe('Integrator — a model using LOOKUP(...) does not falsely reject as circular', () => {
  test('a stock fed by a flow that both uses LOOKUP(TF, ...) and shares a real dependency chain through TF runs correctly', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'rate', units: '', equation: 'LOOKUP(curve, 1) + driver', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [{ id: 'a1', name: 'driver', units: '', equation: '2' }],
      constants: [], causalLinks: [], goals: [],
      // curve's own input variable is 'driver' -- the same variable 'rate'
      // also depends on directly, so the real graph is driver -> curve and
      // driver -> rate, with no edge from rate to curve's OWN computed
      // value (rate only calls LOOKUP(curve, 1), a fixed literal x).
      tableFunctions: [{ id: 'tf1', name: 'curve', inputVariableId: 'a1', outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 10 }], interpolation: 'linear' }],
      experimentDefaults: { stopTime: 3, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 3, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] });
    // rate = LOOKUP(curve, 1) + driver = 10 + 2 = 12/step -> S(3) = 36.
    expect(() => m.run()).not.toThrow();
    const result = m.run();
    expect(result.timeSeries['s1'].at(-1)).toBeCloseTo(36, 6);
  });
});
