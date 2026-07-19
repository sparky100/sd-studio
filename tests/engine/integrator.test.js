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
});
