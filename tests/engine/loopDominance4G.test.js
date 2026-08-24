import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { computeLoopDominance, computeFlowShareScores, computeEquationScores, buildContext } from '../../src/engine/loopDominance.js';

const CONFIG = { stopTime: 20, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: [] };

// Classic births/deaths structure: R1 (pop -> births -> pop, reinforcing,
// via an explicit causal link since births has no sourceStockId to trigger
// the automatic pipe-in) and B1 (pop -> deaths -> pop, balancing, entirely
// from the automatic pipe-in + feedback edges deaths' own equation
// referencing pop triggers). deathFrac grows linearly with TIME (an aging
// effect) so it overtakes the constant birthFrac partway through the run —
// dominance genuinely shifts from R1 to B1, not just a relative-magnitude
// wobble. The exact crossing time isn't paper-derivable in closed form
// (deathFrac's TIME-dependence dilutes B1's own equation-attribution
// component, per ADR-036), so the flip interval is pinned empirically —
// same "verify via node -e, then pin as a regression" approach 4B's own
// loop-detection tests used for a similarly awkward exact case.
function birthsDeathsModel() {
  return {
    stocks: [{ id: 'pop', name: 'pop', units: '', initialEquation: '100' }],
    flows: [
      { id: 'births', name: 'births', units: '', equation: 'pop * 0.1', sourceStockId: null, destStockId: 'pop', biflow: false },
      { id: 'deaths', name: 'deaths', units: '', equation: 'pop * (0.007 + 0.01 * TIME)', sourceStockId: 'pop', destStockId: null, biflow: false },
    ],
    auxiliaries: [], constants: [],
    causalLinks: [{ id: 'cl1', fromId: 'pop', toId: 'births', polarity: '+' }],
    tableFunctions: [], goals: [], subscriptRanges: [], experimentDefaults: {},
  };
}

function runModel(model, config = CONFIG) {
  return buildModel(model, config).run();
}

describe('computeFlowShareScores — flow-share attribution on a two-flow stock', () => {
  test('splits share by |flow| magnitude, both directions competing for the same stock', () => {
    const model = {
      stocks: [{ id: 's1', name: 's1' }],
      flows: [
        { id: 'inflow', name: 'inflow', sourceStockId: null, destStockId: 's1' },
        { id: 'outflow', name: 'outflow', sourceStockId: 's1', destStockId: null },
      ],
    };
    const timeSeries = { inflow: [6], outflow: [2] };
    const scores = computeFlowShareScores(model, timeSeries, 0);
    expect(scores.get('s1').inflow).toBeCloseTo(0.75, 10);
    expect(scores.get('s1').outflow).toBeCloseTo(0.25, 10);
  });

  test('a step where every connected flow is exactly 0 gets 0 shares, not NaN', () => {
    const model = {
      stocks: [{ id: 's1', name: 's1' }],
      flows: [{ id: 'f1', name: 'f1', sourceStockId: null, destStockId: 's1' }],
    };
    const scores = computeFlowShareScores(model, { f1: [0] }, 0);
    expect(scores.get('s1').f1).toBe(0);
  });

  test('a stock with no connected flows gets an empty score map, not a crash', () => {
    const model = { stocks: [{ id: 's1', name: 's1' }], flows: [] };
    const scores = computeFlowShareScores(model, {}, 0);
    expect(scores.get('s1')).toEqual({});
  });
});

describe('computeEquationScores — equation attribution', () => {
  function ctxFor(model) { return buildContext(model); }

  test('a two-input equation splits share by which input actually moved between steps', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'z', name: 'z', equation: 'a + b' }, { id: 'a', name: 'a', equation: '0' }, { id: 'b', name: 'b', equation: '0' }],
      constants: [],
    };
    // a moves 1->2 (delta contributes), b stays fixed at 10 across the step.
    const ctx = ctxFor(model);
    const scores = computeEquationScores(ctx, { z: [11, 12], a: [1, 2], b: [10, 10] }, [0, 1], 0);
    expect(scores.get('z').a).toBeCloseTo(1, 10);
    expect(scores.get('z').b).toBeCloseTo(0, 10);
  });

  test('shares sum to 1 across every input when something actually changed', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'z', name: 'z', equation: 'a * 2 + b * 3' }, { id: 'a', name: 'a', equation: '0' }, { id: 'b', name: 'b', equation: '0' }],
      constants: [],
    };
    const ctx = ctxFor(model);
    const scores = computeEquationScores(ctx, { z: [0, 0], a: [1, 4], b: [2, 1] }, [0, 1], 0);
    const total = Object.values(scores.get('z')).reduce((x, y) => x + y, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  test('a step where every input is unchanged gives 0 shares, not NaN', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'z', name: 'z', equation: 'a + b' }, { id: 'a', name: 'a', equation: '0' }, { id: 'b', name: 'b', equation: '0' }],
      constants: [],
    };
    const ctx = ctxFor(model);
    const scores = computeEquationScores(ctx, { z: [5, 5], a: [1, 1], b: [4, 4] }, [0, 1], 0);
    expect(scores.get('z').a).toBe(0);
    expect(scores.get('z').b).toBe(0);
  });

  test('a variable using DELAY/INITIAL/stochastic is excluded from astById entirely (not reconstructable)', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [
        { id: 'z1', name: 'z1', equation: 'DELAY1(a, 3)' },
        { id: 'z2', name: 'z2', equation: 'INITIAL(a)' },
        { id: 'z3', name: 'z3', equation: 'NORMAL(0, 1)' },
        { id: 'z4', name: 'z4', equation: 'a + 1' }, // control: plain, IS reconstructable
        { id: 'a', name: 'a', equation: '0' },
      ],
      constants: [],
    };
    const ctx = ctxFor(model);
    expect(ctx.astById.has('z1')).toBe(false);
    expect(ctx.astById.has('z2')).toBe(false);
    expect(ctx.astById.has('z3')).toBe(false);
    expect(ctx.astById.has('z4')).toBe(true);
  });

  test('LOOKUP(table, x) IS reconstructable (static table data, no integrator state)', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'z', name: 'z', equation: 'LOOKUP(tbl, a)' }, { id: 'a', name: 'a', equation: '0' }],
      constants: [],
      tableFunctions: [{ id: 'tbl', name: 'tbl', xPoints: [0, 1], yPoints: [0, 10] }],
    };
    const ctx = ctxFor(model);
    expect(ctx.astById.has('z')).toBe(true);
  });
});

describe('buildContext — subscripted models are a clean, honest unsupported gate', () => {
  test('any subscripted stock/flow/aux/constant marks the whole model unsupported', () => {
    const model = {
      stocks: [{ id: 's1', name: 's1', subscripts: ['region'] }],
      flows: [], auxiliaries: [], constants: [],
    };
    expect(buildContext(model).unsupported).toBe('subscripted');
  });

  test('a scalar-only model is supported', () => {
    const model = { stocks: [{ id: 's1', name: 's1' }], flows: [], auxiliaries: [], constants: [] };
    expect(buildContext(model).unsupported).toBeNull();
  });
});

describe('computeLoopDominance — full pipeline', () => {
  test('a subscripted model is reported unsupported, not silently (or wrongly) scored', () => {
    const model = { ...birthsDeathsModel() };
    model.stocks = model.stocks.map(s => ({ ...s, subscripts: ['region'] }));
    const result = runModel(birthsDeathsModel());
    const dom = computeLoopDominance(model, result);
    expect(dom.unsupported).toBe('subscripted');
    expect(dom.loops).toEqual([]);
    expect(dom.intervals).toEqual([]);
  });

  test('a model with zero detected loops returns no loops, no intervals, no crash', () => {
    const model = {
      stocks: [{ id: 's1', name: 's1', initialEquation: '10' }],
      flows: [{ id: 'f1', name: 'f1', equation: '1', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [], constants: [], causalLinks: [], tableFunctions: [], subscriptRanges: [], experimentDefaults: {},
    };
    const result = runModel(model);
    const dom = computeLoopDominance(model, result);
    expect(dom.unsupported).toBeNull();
    expect(dom.loops).toEqual([]);
    expect(dom.intervals).toEqual([]);
  });

  test('births/deaths: dominance flips from R1 (reinforcing) to B1 (balancing) at the pinned interval', () => {
    const model = birthsDeathsModel();
    const result = runModel(model);
    const dom = computeLoopDominance(model, result);

    expect(dom.loops.map(l => l.id).sort()).toEqual(['B1', 'R1']);
    // 40 recorded intervals over stopTime=20 at dt=0.5.
    expect(dom.intervals.length).toBe(40);

    for (let i = 0; i < 31; i++) expect(dom.intervals[i].dominantLoopId).toBe('R1');
    for (let i = 31; i < dom.intervals.length; i++) expect(dom.intervals[i].dominantLoopId).toBe('B1');
  });

  test('every interval\'s shares sum to 1 (or 0 on a degenerate step), never NaN or something else', () => {
    const model = birthsDeathsModel();
    const result = runModel(model);
    const dom = computeLoopDominance(model, result);
    for (const iv of dom.intervals) {
      const sum = iv.shares.reduce((a, s) => a + (s.share ?? 0), 0);
      expect(Number.isFinite(sum)).toBe(true);
      expect(sum === 0 || Math.abs(sum - 1) < 1e-9).toBe(true);
      for (const s of iv.shares) if (s.share != null) expect(Number.isNaN(s.share)).toBe(false);
    }
  });

  test('a loop routing through a DELAY-using variable is null every interval, never crashing the whole computation', () => {
    const model = {
      stocks: [{ id: 's1', name: 's1', initialEquation: '10' }],
      flows: [{ id: 'f1', name: 'f1', equation: 'DELAY1(s1, 2) * 0.1', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [], constants: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'f1', polarity: '+' }],
      tableFunctions: [], subscriptRanges: [], experimentDefaults: {},
    };
    const config = { ...CONFIG, stopTime: 5 };
    const result = runModel(model, config);
    const dom = computeLoopDominance(model, result);
    expect(dom.loops.length).toBe(1);
    for (const iv of dom.intervals) {
      expect(iv.shares[0].share).toBeNull();
      expect(iv.dominantLoopId).toBeNull();
    }
  });

  test('when one of two loops is null every interval, the other is always dominant with share 1 (nulls excluded from, not folded into, the normalisation)', () => {
    const model = {
      stocks: [{ id: 's1', name: 's1', initialEquation: '10' }],
      flows: [
        { id: 'f1', name: 'f1', equation: 'DELAY1(s1, 2) * 0.05', sourceStockId: null, destStockId: 's1' },
        { id: 'f2', name: 'f2', equation: 's1 * 0.02', sourceStockId: 's1', destStockId: null },
      ],
      auxiliaries: [], constants: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'f1', polarity: '+' }],
      tableFunctions: [], subscriptRanges: [], experimentDefaults: {},
    };
    const config = { ...CONFIG, stopTime: 5 };
    const result = runModel(model, config);
    const dom = computeLoopDominance(model, result);
    expect(dom.loops.length).toBe(2);
    const balancingLoop = dom.loops.find(l => l.type === 'B');
    for (const iv of dom.intervals) {
      const balancingShare = iv.shares.find(s => s.loopId === balancingLoop.id).share;
      const reinforcingShare = iv.shares.find(s => s.loopId !== balancingLoop.id).share;
      expect(reinforcingShare).toBeNull();
      expect(balancingShare).toBe(1);
      expect(iv.dominantLoopId).toBe(balancingLoop.id);
    }
  });
});
