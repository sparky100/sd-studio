import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { initialEvaluableAuxNames } from '../../src/engine/initialEvaluation.js';

// 3G (FN-06): dependency-ordered initial evaluation — stock initials may
// reference auxiliaries computed purely from constants.

const defaults = { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false };

function run(model, config = {}) {
  return buildModel({
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { ...defaults },
    ...model,
  }, { ...defaults, ...config }).run();
}

describe('initialEvaluableAuxNames — the shared classification', () => {
  const base = {
    stocks: [{ id: 's1', name: 'S', initialEquation: '1' }],
    flows: [{ id: 'f1', name: 'flowin', equation: '1', sourceStockId: null, destStockId: 's1' }],
    constants: [{ id: 'c1', name: 'k', value: 2 }],
    tableFunctions: [{ id: 'tf1', name: 'curve', inputVariableId: 'c1', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' }],
  };

  test('classifies constants-only, chained, and disqualified auxiliaries correctly', () => {
    const names = initialEvaluableAuxNames({
      ...base,
      auxiliaries: [
        { id: 'a1', name: 'fromConst', equation: 'k * 3' },
        { id: 'a2', name: 'chained', equation: 'fromConst + 1' },
        { id: 'a3', name: 'fromStock', equation: 'S * 2' },
        { id: 'a4', name: 'fromFlow', equation: 'flowin + 1' },
        { id: 'a5', name: 'withDelay', equation: 'DELAY1(k, 4)' },
        { id: 'a6', name: 'withNoise', equation: 'NORMAL(k, 1)' },
        { id: 'a7', name: 'viaLookup', equation: 'LOOKUP(curve, k)' },
        { id: 'a8', name: 'bareTable', equation: 'curve * 2' },
        { id: 'a9', name: 'viaBad', equation: 'fromStock + 1' },
      ],
    });
    expect(names).toEqual(new Set(['fromConst', 'chained', 'viaLookup']));
  });

  test('a cycle among auxiliaries disqualifies its members without recursing forever', () => {
    const names = initialEvaluableAuxNames({
      ...base,
      auxiliaries: [
        { id: 'a1', name: 'x1', equation: 'x2 + 1' },
        { id: 'a2', name: 'x2', equation: 'x1 + 1' },
      ],
    });
    expect(names.size).toBe(0);
  });
});

describe('run-time initial pass', () => {
  test('the equilibrium idiom: Stock = desired_level starts flat', () => {
    const r = run({
      constants: [{ id: 'c1', name: 'target', units: '', value: 50 }, { id: 'c2', name: 'adjTime', units: '', value: 5 }],
      auxiliaries: [{ id: 'a1', name: 'desired', units: '', equation: 'target' }],
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: 'desired', nonNegative: false }],
      flows: [{ id: 'f1', name: 'adjust', units: '', equation: '(desired - S) / adjTime', sourceStockId: null, destStockId: 's1', biflow: true }],
    }, { outputVariables: ['s1'] });
    expect(r.timeSeries['s1'].every(v => v === 50)).toBe(true);
  });

  test('chained auxiliaries resolve in dependency order', () => {
    const r = run({
      constants: [{ id: 'c1', name: 'k', units: '', value: 10 }],
      auxiliaries: [
        { id: 'a2', name: 'second', units: '', equation: 'first * 2' },
        { id: 'a1', name: 'first', units: '', equation: 'k + 5' },
      ],
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: 'second', nonNegative: false }],
      flows: [],
    }, { outputVariables: ['s1'] });
    expect(r.timeSeries['s1'][0]).toBe(30); // (10+5)*2
  });

  test('initials evaluate at TIME = startTime with auxiliaries in scope', () => {
    const r = run({
      constants: [{ id: 'c1', name: 'k', units: '', value: 2 }],
      auxiliaries: [{ id: 'a1', name: 'scaled', units: '', equation: 'TIME * k' }],
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: 'scaled', nonNegative: false }],
      flows: [],
    }, { startTime: 7, stopTime: 10, outputVariables: ['s1'] });
    expect(r.timeSeries['s1'][0]).toBe(14); // 7 * 2
  });

  test('a delay whose input references the stock still initialises against the properly-seeded stock (equilibrium stays flat)', () => {
    const r = run({
      constants: [{ id: 'c1', name: 'target', units: '', value: 50 }],
      auxiliaries: [
        { id: 'a1', name: 'desired', units: '', equation: 'target' },
        { id: 'a2', name: 'perceived', units: '', equation: 'SMOOTH(S, 4)' },
      ],
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: 'desired', nonNegative: false }],
      flows: [{ id: 'f1', name: 'adjust', units: '', equation: '(desired - perceived) / 5', sourceStockId: null, destStockId: 's1', biflow: true }],
    }, { outputVariables: ['s1', 'a2'] });
    // SMOOTH(S, 4) initialises to S's first value (50) — the whole system
    // starts and stays at equilibrium.
    expect(r.timeSeries['s1'].every(v => Math.abs(v - 50) < 1e-9)).toBe(true);
    expect(r.timeSeries['a2'].every(v => Math.abs(v - 50) < 1e-9)).toBe(true);
  });
});
