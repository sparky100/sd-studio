import { describe, test, expect } from 'vitest';
import { findDrivers, findUses } from '../../src/engine/causalTracing.js';
import { referenceModels } from '../../src/data/referenceModels.js';

// 4C (FN-14): runtime causal tracing — one hop back (drivers) / forward (uses).

function model(overrides = {}) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
    ...overrides,
  };
}

describe('findDrivers', () => {
  test('a stock\'s drivers are its in/outflows, not its initial equation', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'inventory', initialEquation: 'seed_level' }],
      flows: [
        { id: 'f1', name: 'inflow', equation: '1', sourceStockId: null, destStockId: 's1' },
        { id: 'f2', name: 'outflow', equation: '1', sourceStockId: 's1', destStockId: null },
      ],
      constants: [{ id: 'c1', name: 'seed_level', value: 10 }],
    });
    const drivers = findDrivers(m, 's1');
    expect(drivers.map(d => d.id).sort()).toEqual(['f1', 'f2']);
    expect(drivers.every(d => d.kind === 'flow')).toBe(true);
    expect(drivers.some(d => d.id === 'c1')).toBe(false); // initial-equation reference excluded by design
  });

  test('a flow\'s drivers are the variables its equation references', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'inventory', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'reorder', equation: 'target - inventory', sourceStockId: null, destStockId: 's1' }],
      constants: [{ id: 'c1', name: 'target', value: 100 }],
    });
    const drivers = findDrivers(m, 'f1');
    expect(drivers.map(d => d.id).sort()).toEqual(['c1', 's1']);
  });

  test('an auxiliary\'s drivers work the same way as a flow\'s', () => {
    const m = model({
      constants: [{ id: 'c1', name: 'a', value: 1 }, { id: 'c2', name: 'b', value: 2 }],
      auxiliaries: [{ id: 'a1', name: 'total', equation: 'a + b' }],
    });
    const drivers = findDrivers(m, 'a1');
    expect(drivers.map(d => d.id).sort()).toEqual(['c1', 'c2']);
  });

  test('a constant has no drivers', () => {
    const m = model({ constants: [{ id: 'c1', name: 'k', value: 5 }] });
    expect(findDrivers(m, 'c1')).toEqual([]);
  });

  test('a table function has no drivers', () => {
    const m = model({ tableFunctions: [{ id: 't1', name: 'lookup_table', xyData: [] }] });
    expect(findDrivers(m, 't1')).toEqual([]);
  });

  test('TIME is a driver, annotated with kind "time", not silently dropped', () => {
    const m = model({ auxiliaries: [{ id: 'a1', name: 'clock', equation: 'TIME * 2' }] });
    const drivers = findDrivers(m, 'a1');
    expect(drivers).toEqual([{ id: 'TIME', name: 'TIME', kind: 'time' }]);
  });

  test('a table function referenced via LOOKUP is a driver, annotated with kind "tableFunction"', () => {
    const m = model({
      constants: [{ id: 'c1', name: 'x', value: 1 }],
      tableFunctions: [{ id: 't1', name: 'response_curve', inputVariableId: 'c1', xyData: [] }],
      auxiliaries: [{ id: 'a1', name: 'response', equation: 'LOOKUP(response_curve, x)' }],
    });
    const drivers = findDrivers(m, 'a1');
    expect(drivers).toEqual(expect.arrayContaining([
      { id: 't1', name: 'response_curve', kind: 'tableFunction' },
      { id: 'c1', name: 'x', kind: 'constant' },
    ]));
  });

  test('an unknown id returns no drivers, not a crash', () => {
    expect(findDrivers(model(), 'ghost')).toEqual([]);
  });

  test('a parse-error equation degrades to no drivers, not a crash', () => {
    const m = model({ auxiliaries: [{ id: 'a1', name: 'broken', equation: '2 + * 3' }] });
    expect(findDrivers(m, 'a1')).toEqual([]);
  });

  test('duplicate references (the same variable appearing twice) are deduplicated', () => {
    const m = model({
      constants: [{ id: 'c1', name: 'x', value: 1 }],
      auxiliaries: [{ id: 'a1', name: 'squared', equation: 'x * x' }],
    });
    expect(findDrivers(m, 'a1')).toEqual([{ id: 'c1', name: 'x', kind: 'constant' }]);
  });
});

describe('findUses', () => {
  test('reverse of an equation-reference driver relationship', () => {
    const m = model({
      constants: [{ id: 'c1', name: 'target', value: 100 }],
      stocks: [{ id: 's1', name: 'inventory', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'reorder', equation: 'target - inventory', sourceStockId: null, destStockId: 's1' }],
    });
    expect(findUses(m, 'c1')).toEqual([{ id: 'f1', name: 'reorder', kind: 'flow' }]);
    expect(findUses(m, 's1')).toEqual(expect.arrayContaining([{ id: 'f1', name: 'reorder', kind: 'flow' }]));
  });

  test('a stock is used by its in/outflows even when its own name never appears in their equations', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'inventory', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'inflow', equation: '5', sourceStockId: null, destStockId: 's1' }], // doesn't reference "inventory" by name
    });
    expect(findUses(m, 's1')).toEqual([{ id: 'f1', name: 'inflow', kind: 'flow' }]);
  });

  test('an unused constant has no uses', () => {
    const m = model({ constants: [{ id: 'c1', name: 'unused', value: 1 }] });
    expect(findUses(m, 'c1')).toEqual([]);
  });

  test('an unknown id returns no uses, not a crash', () => {
    expect(findUses(model(), 'ghost')).toEqual([]);
  });
});

// Plan acceptance criterion: "a three-level drill on a reference model" —
// exercised here at the engine level (re-rooting is just calling
// findDrivers again on the previous hop's result, which is exactly what
// CausesStripPanel.jsx's own `reroot` does).
describe('a three-level drill on the SIR reference model', () => {
  const sir = referenceModels.find(m => m.name === 'SIR Epidemic');

  test('recovery_rate -> Infected -> infection_rate -> {beta, Susceptible, Infected, total_population}', () => {
    const recoveryDrivers = findDrivers(sir, 'recovery_rate');
    expect(recoveryDrivers.map(d => d.name).sort()).toEqual(['Infected', 'gamma']);

    const infectedId = recoveryDrivers.find(d => d.name === 'Infected').id;
    const infectedDrivers = findDrivers(sir, infectedId); // hop 2: a stock's drivers are its in/outflows
    expect(infectedDrivers.map(d => d.name).sort()).toEqual(['infection_rate', 'recovery_rate']);

    const infectionRateId = infectedDrivers.find(d => d.name === 'infection_rate').id;
    const infectionRateDrivers = findDrivers(sir, infectionRateId); // hop 3
    expect(infectionRateDrivers.map(d => d.name).sort()).toEqual(['Infected', 'Susceptible', 'beta', 'total_population']);
  });
});

describe('drivers/uses are exact inverses one hop apart', () => {
  test('re-rooting from a driver back to the original finds it among its uses', () => {
    const m = model({
      constants: [{ id: 'c1', name: 'x', value: 1 }],
      auxiliaries: [{ id: 'a1', name: 'y', equation: 'x * 2' }],
    });
    const drivers = findDrivers(m, 'a1');
    expect(drivers).toEqual([{ id: 'c1', name: 'x', kind: 'constant' }]);
    // Re-root on the driver (the causes-strip's own drill-down action) —
    // its uses must include the variable we started from.
    const uses = findUses(m, 'c1');
    expect(uses.some(u => u.id === 'a1')).toBe(true);
  });
});
