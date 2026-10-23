import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { computeLoopDominance, stockLinkScore, equationLinkScores, buildContext } from '../../src/engine/loopDominance.js';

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

describe('stockLinkScore — LTM flow -> stock link', () => {
  const model = {
    stocks: [{ id: 's', name: 's' }],
    flows: [
      { id: 'inf', name: 'inf', sourceStockId: null, destStockId: 's' },
      { id: 'out', name: 'out', sourceStockId: 's', destStockId: null },
    ],
  };
  const ctx = buildContext(model);

  test('the denominator is the change in NET flow: inflow +|Δi|/Δnet, outflow −|Δo|/Δnet', () => {
    // inflow 10 -> 16 (+6), outflow 4 -> 6 (+2): net 6 -> 10, Δnet = +4
    const ts = { inf: [10, 16], out: [4, 6] };
    expect(stockLinkScore(ctx, ts, 0, { kind: 'inflow', flowId: 'inf', stockId: 's' })).toBeCloseTo(6 / 4, 12);
    expect(stockLinkScore(ctx, ts, 0, { kind: 'outflow', flowId: 'out', stockId: 's' })).toBeCloseTo(-2 / 4, 12);
  });

  test('a single-flow stock gives that flow a score of magnitude 1', () => {
    const one = buildContext({ stocks: [{ id: 's', name: 's' }], flows: [{ id: 'f', name: 'f', sourceStockId: null, destStockId: 's' }] });
    expect(Math.abs(stockLinkScore(one, { f: [3, 5] }, 0, { kind: 'inflow', flowId: 'f', stockId: 's' }))).toBeCloseTo(1, 12);
  });

  test('no change in the net flow, or in the flow, scores 0 — never NaN or Infinity', () => {
    expect(stockLinkScore(ctx, { inf: [5, 5], out: [2, 2] }, 0, { kind: 'inflow', flowId: 'inf', stockId: 's' })).toBe(0);
    // both flows move together: Δnet = 0
    expect(stockLinkScore(ctx, { inf: [5, 7], out: [2, 4] }, 0, { kind: 'inflow', flowId: 'inf', stockId: 's' })).toBe(0);
  });

  test('a missing recorded value is null (unscorable), not 0', () => {
    expect(stockLinkScore(ctx, { inf: [5, NaN], out: [2, 2] }, 0, { kind: 'inflow', flowId: 'inf', stockId: 's' })).toBeNull();
  });
});

describe('equationLinkScores — LTM auxiliary/flow link', () => {
  function ctxFor(model) { return buildContext(model); }
  const scopeAt = (ts, i) => Object.fromEntries(Object.entries(ts).map(([k, v]) => [k, v[i]]));

  test('LS = |Δz_x/Δz|·sign(Δz_x/Δx): only the input that moved is credited, with its sign', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'z', name: 'z', equation: 'a - b' }, { id: 'a', name: 'a', equation: '0' }, { id: 'b', name: 'b', equation: '0' }],
      constants: [],
    };
    const ctx = ctxFor(model);
    // a: 10 -> 13, b: 4 -> 5  =>  z: 6 -> 8, Δz = 2
    const ts = { a: [10, 13], b: [4, 5], z: [6, 8] };
    const m = equationLinkScores(ctx, scopeAt(ts, 0), scopeAt(ts, 1), ts, 0, 'z');
    expect(m.get('a')).toBeCloseTo(3 / 2, 12);   // Δz_a = +3
    expect(m.get('b')).toBeCloseTo(-1 / 2, 12);  // Δz_b = −1, Δb > 0 => negative link
  });

  test('scores need not sum to 1 (they are not normalised across inputs)', () => {
    const model = { stocks: [], flows: [], auxiliaries: [{ id: 'z', name: 'z', equation: 'a * b' }, { id: 'a', name: 'a', equation: '0' }, { id: 'b', name: 'b', equation: '0' }], constants: [] };
    const ctx = ctxFor(model);
    const ts = { a: [2, 3], b: [5, 7], z: [10, 21] };
    const m = equationLinkScores(ctx, scopeAt(ts, 0), scopeAt(ts, 1), ts, 0, 'z');
    expect(m.get('a')).toBeCloseTo(5 / 11, 12);
    expect(m.get("b")).toBeCloseTo(4 / 11, 12);
    expect(m.get('a') + m.get('b')).not.toBeCloseTo(1, 3);
  });

  test('Δz = 0 or Δx = 0 gives 0, not NaN', () => {
    const model = { stocks: [], flows: [], auxiliaries: [{ id: 'z', name: 'z', equation: 'a + b' }, { id: 'a', name: 'a', equation: '0' }, { id: 'b', name: 'b', equation: '0' }], constants: [] };
    const ctx = ctxFor(model);
    const still = { a: [1, 1], b: [4, 4], z: [5, 5] };
    const m = equationLinkScores(ctx, scopeAt(still, 0), scopeAt(still, 1), still, 0, 'z');
    expect(m.get('a')).toBe(0);
    expect(m.get('b')).toBe(0);
    const cancel = { a: [1, 2], b: [4, 3], z: [5, 5] };
    const c = equationLinkScores(ctx, scopeAt(cancel, 0), scopeAt(cancel, 1), cancel, 0, 'z');
    expect(c.get('a')).toBe(0);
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
  test('a subscripted model that can\'t be written per element is reported unsupported, not guessed', () => {
    // pop is subscripted on a range the model doesn't define, so births'
    // scalar read of it has no element to resolve to.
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

  test('births/deaths: dominance flips from R1 (reinforcing) to B1 (balancing) when deaths overtake births', () => {
    const model = birthsDeathsModel();
    const result = runModel(model);
    const dom = computeLoopDominance(model, result);

    expect(dom.loops.map(l => l.id).sort()).toEqual(['B1', 'R1']);
    // 40 recorded intervals over stopTime=20 at dt=0.5.
    expect(dom.intervals.length).toBe(40);

    // Deaths = births when 0.007 + 0.01·TIME = 0.1, i.e. TIME = 9.3 = interval
    // 18.6: the handover is where the net flow turns, interval 19. (The old
    // equation-share attribution put it at 31, long after the structure had
    // changed.)
    for (let i = 0; i < 19; i++) expect(dom.intervals[i].dominantLoopId).toBe('R1');
    for (let i = 19; i < dom.intervals.length; i++) expect(dom.intervals[i].dominantLoopId).toBe('B1');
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

  // A model whose only loop runs through a delay can't be ranked at all
  // ("mostly unscored"): it is reported as such, not as a null share.
  test('a model whose every loop routes through a DELAY-using variable is reported as not analysable, not ranked', () => {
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
    expect(dom.tooComplex).toMatchObject({ reason: 'mostly-unscored', loopsFound: 1, unscored: 1 });
    expect(dom.loops).toEqual([]);
    expect(dom.intervals).toEqual([]);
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
