import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';

// 3C (ADR-032): uniflow enforcement (FN-04/D7) and conservation-safe
// nonNegative stocks (FN-05/D8).

const defaults = { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false };

function run(model, config = {}) {
  return buildModel({
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { ...defaults },
    ...model,
  }, { ...defaults, ...config }).run();
}

describe('FN-04/D7 — uniflow (non-biflow) rates clamp at zero', () => {
  const model = (biflow) => ({
    stocks: [
      { id: 'a', name: 'A', units: '', initialEquation: '100', nonNegative: false },
      { id: 'b', name: 'B', units: '', initialEquation: '100', nonNegative: false },
    ],
    // Rate goes negative from t >= 5: +2 before, -3 after.
    flows: [{ id: 'f1', name: 'transfer', units: '', equation: '2 - STEP(5, 5)', sourceStockId: 'a', destStockId: 'b', biflow }],
  });

  test('a uniflow that computes negative is applied as zero — the destination stops growing instead of draining back', () => {
    const r = run(model(false), { outputVariables: ['a', 'b', 'f1'] });
    // Before t=5: A drains 2/step into B. After: clamped to 0, both freeze.
    expect(r.timeSeries['b'].at(-1)).toBe(110); // 100 + 2*5, then frozen
    expect(r.timeSeries['a'].at(-1)).toBe(90);
    // The recorded flow series shows the APPLIED (clamped) rate.
    expect(r.timeSeries['f1'].at(-1)).toBe(0);
    expect(r.warnings.filter(w => w.includes("Flow 'transfer'") && w.includes('clamped at zero'))).toHaveLength(1);
  });

  test('the same flow marked biflow flows backwards freely, with no warning', () => {
    const r = run(model(true), { outputVariables: ['a', 'b', 'f1'] });
    expect(r.timeSeries['b'].at(-1)).toBeLessThan(110); // drained back
    expect(r.timeSeries['a'].at(-1)).toBeGreaterThan(90);
    expect(r.timeSeries['f1'].at(-1)).toBe(-3);
    expect(r.warnings.some(w => w.includes('clamped at zero'))).toBe(false);
  });

  test('a downstream auxiliary sees the clamped value, not the raw negative', () => {
    const r = run({
      ...model(false),
      auxiliaries: [{ id: 'x1', name: 'doubled', units: '', equation: 'transfer * 2' }],
    }, { outputVariables: ['x1'] });
    expect(r.timeSeries['x1'].at(-1)).toBe(0); // 2 * clamped 0, not 2 * -3
  });
});

describe('FN-05/D8 — conservation-safe nonNegative stocks', () => {
  test('an overdrawn stock lands at exactly 0 under Euler, not below and clamped', () => {
    const r = run({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '10', nonNegative: true }],
      flows: [{ id: 'f1', name: 'drain', units: '', equation: '4', sourceStockId: 's1', destStockId: null, biflow: false }],
    }, { outputVariables: ['s1', 'f1'] });
    // 10 → 6 → 2 → 0 (third step limited to 2), then held at 0.
    expect(r.timeSeries['s1'].slice(0, 5)).toEqual([10, 6, 2, 0, 0]);
    // The recorded drain shows the applied rates: 4, 4, 2, 0, ...
    expect(r.timeSeries['f1'].slice(0, 5)).toEqual([4, 4, 2, 0, 0]);
  });

  test('mass is conserved through a chain: the destination receives exactly what the source gave up', () => {
    const r = run({
      stocks: [
        { id: 'a', name: 'A', units: '', initialEquation: '10', nonNegative: true },
        { id: 'b', name: 'B', units: '', initialEquation: '0', nonNegative: false },
      ],
      flows: [{ id: 'f1', name: 'move', units: '', equation: '4', sourceStockId: 'a', destStockId: 'b', biflow: false }],
    }, { outputVariables: ['a', 'b'] });
    const a = r.timeSeries['a'], b = r.timeSeries['b'];
    // Total is constant at every recorded step — the old post-hoc clamp
    // created 2 units from nothing on the overdraw step (B received the
    // full 4 while A only had 2 left).
    for (let i = 0; i < a.length; i++) expect(a[i] + b[i]).toBeCloseTo(10, 10);
    expect(b.at(-1)).toBeCloseTo(10, 10);
  });

  test('two outflows scale proportionally when together they overdraw', () => {
    const r = run({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '6', nonNegative: true }],
      flows: [
        { id: 'f1', name: 'big', units: '', equation: '6', sourceStockId: 's1', destStockId: null, biflow: false },
        { id: 'f2', name: 'small', units: '', equation: '2', sourceStockId: 's1', destStockId: null, biflow: false },
      ],
    }, { outputVariables: ['s1', 'f1', 'f2'] });
    // Step 0: total demand 8 > 6 available → factor 6/8 = 0.75.
    expect(r.timeSeries['f1'][0]).toBeCloseTo(4.5, 10);
    expect(r.timeSeries['f2'][0]).toBeCloseTo(1.5, 10);
    expect(r.timeSeries['s1'][1]).toBeCloseTo(0, 10);
  });

  test('inflows raise the available budget: outflow up to stock/dt + inflow is not limited', () => {
    const r = run({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '2', nonNegative: true }],
      flows: [
        { id: 'fin', name: 'feed', units: '', equation: '3', sourceStockId: null, destStockId: 's1', biflow: false },
        { id: 'fout', name: 'use', units: '', equation: '5', sourceStockId: 's1', destStockId: null, biflow: false },
      ],
    }, { outputVariables: ['s1', 'fout'] });
    // Available per step = 2 (stock) + 3 (inflow) = 5 — exactly demand:
    // never limited, stock sits at 0 from step 1 with full throughput.
    expect(r.timeSeries['fout'][0]).toBeCloseTo(5, 10);
    expect(r.timeSeries['s1'][1]).toBeCloseTo(0, 10);
    expect(r.timeSeries['fout'][1]).toBeCloseTo(3, 10); // steady state: pass-through of the inflow
    expect(r.warnings.filter(w => w.includes('outflows were limited'))).toHaveLength(1); // step 1+ limits 5→3, warned once
  });

  test('a model that never overdraws is numerically untouched by the constraint', () => {
    const model = {
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '1000', nonNegative: true }],
      flows: [{ id: 'f1', name: 'drain', units: '', equation: '0.05 * S', sourceStockId: 's1', destStockId: null, biflow: false }],
    };
    const constrained = run(model, { outputVariables: ['s1'] });
    const unconstrained = run({
      ...model,
      stocks: [{ ...model.stocks[0], nonNegative: false }],
    }, { outputVariables: ['s1'] });
    expect(constrained.timeSeries['s1']).toEqual(unconstrained.timeSeries['s1']);
    expect(constrained.warnings).toHaveLength(0);
  });

  test('RK4: the overdrawn stock stays at or extremely near zero with mass conserved', () => {
    const r = run({
      stocks: [
        { id: 'a', name: 'A', units: '', initialEquation: '10', nonNegative: true },
        { id: 'b', name: 'B', units: '', initialEquation: '0', nonNegative: false },
      ],
      flows: [{ id: 'f1', name: 'move', units: '', equation: '4', sourceStockId: 'a', destStockId: 'b', biflow: false }],
    }, { integrationMethod: 'rk4', outputVariables: ['a', 'b'] });
    const a = r.timeSeries['a'], b = r.timeSeries['b'];
    for (let i = 0; i < a.length; i++) {
      expect(a[i]).toBeGreaterThanOrEqual(-1e-9);
      expect(a[i] + b[i]).toBeCloseTo(10, 6);
    }
  });
});
