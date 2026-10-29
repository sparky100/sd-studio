import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { parseEquation } from '../../src/engine/equations.js';
import { createPrng, sampleTriangular, sampleExponential, samplePoisson, sampleLognormal } from '../../src/engine/distributions.js';
import { sampleParameterValue } from '../../src/engine/monteCarlo.js';

// 3E (FN-02 + FN-13's distribution half): builtin library expansion.

const defaults = { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false };

function run(model, config = {}) {
  return buildModel({
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { ...defaults },
    ...model,
  }, { ...defaults, ...config }).run();
}

describe('DELAY_N / SMOOTH_N — arbitrary-order exponential delay', () => {
  const input = 'STEP(10, 1)';

  function series(equation) {
    const r = run({ auxiliaries: [{ id: 'a1', name: 'out', units: '', equation }] }, { outputVariables: ['a1'], dt: 0.5 });
    return r.timeSeries['a1'];
  }

  test('DELAY_N at order 3 is exactly DELAY3', () => {
    expect(series(`DELAY_N(${input}, 4, 3)`)).toEqual(series(`DELAY3(${input}, 4)`));
  });

  test('DELAY_N at order 1 is exactly DELAY1', () => {
    expect(series(`DELAY_N(${input}, 4, 1)`)).toEqual(series(`DELAY1(${input}, 4)`));
  });

  test('SMOOTH_N mirrors DELAY_N (same mathematics, perception name)', () => {
    expect(series(`SMOOTH_N(${input}, 4, 5)`)).toEqual(series(`DELAY_N(${input}, 4, 5)`));
  });

  test('higher order responds later then sharper than lower order', () => {
    const n2 = series(`DELAY_N(${input}, 4, 2)`);
    const n8 = series(`DELAY_N(${input}, 4, 8)`);
    // Shortly after the step, the high-order cascade has passed less through.
    const early = 6; // t = 3
    expect(n8[early]).toBeLessThan(n2[early]);
  });

  test('a computed (non-literal) order is a validation error', () => {
    const m = buildModel({
      stocks: [], flows: [], constants: [{ id: 'c1', name: 'n', units: '', value: 3 }],
      auxiliaries: [{ id: 'a1', name: 'out', units: '', equation: 'DELAY_N(10, 4, n)' }],
      tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { ...defaults },
    }, { ...defaults });
    expect(m.validate().errors.some(e => e.includes('DELAY_N') && e.includes('plain number'))).toBe(true);
  });
});

describe('explicit initial values — 3-arg delays and the Vensim I-aliases', () => {
  test('DELAY1(input, T, initial) starts at the explicit initial, not the input', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 'd', units: '', equation: 'DELAY1(10, 4, 2)' }] }, { outputVariables: ['a1'] });
    expect(r.timeSeries['a1'][0]).toBe(2);
    expect(r.timeSeries['a1'].at(-1)).toBeGreaterThan(5); // relaxing toward 10
  });

  test('DELAY1I parses as an alias of the 3-arg DELAY1', () => {
    const p = parseEquation('DELAY1I(x, 5, 2)', new Set(['x']));
    expect(p.ok).toBe(true);
    expect(p.ast.name).toBe('DELAY1');
    expect(p.ast.args).toHaveLength(3);
  });

  test('all four I-aliases run identically to their 3-arg canonical forms', () => {
    for (const [alias, canon] of [['DELAY1I', 'DELAY1'], ['DELAY3I', 'DELAY3'], ['SMOOTHI', 'SMOOTH'], ['SMOOTH3I', 'SMOOTH3']]) {
      const a = run({ auxiliaries: [{ id: 'a1', name: 'd', units: '', equation: `${alias}(STEP(10, 1), 4, 2)` }] }, { outputVariables: ['a1'] });
      const c = run({ auxiliaries: [{ id: 'a1', name: 'd', units: '', equation: `${canon}(STEP(10, 1), 4, 2)` }] }, { outputVariables: ['a1'] });
      expect(a.timeSeries['a1']).toEqual(c.timeSeries['a1']);
    }
  });
});

describe('TREND — perceived fractional growth rate', () => {
  test('a flat input with initial trend 0 reports 0 forever', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 'tr', units: '', equation: 'TREND(10, 5, 0)' }] }, { outputVariables: ['a1'] });
    expect(r.timeSeries['a1'].every(v => v === 0)).toBe(true);
  });

  test('the initial trend argument sets the reported trend at t0, then decays toward 0 on a flat input', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 'tr', units: '', equation: 'TREND(10, 5, 0.1)' }] }, { outputVariables: ['a1'] });
    const s = r.timeSeries['a1'];
    expect(s[0]).toBeCloseTo(0.1, 10); // avg0 = 10/(1 + 0.1*5) → exactly 0.1
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeLessThan(s[i - 1]);
    expect(s.at(-1)).toBeGreaterThan(0);
  });

  test('a growing input reports a positive trend', () => {
    const r = run({ auxiliaries: [
      { id: 'inp', name: 'inp', units: '', equation: '10 + RAMP(1, 0)' },
      { id: 'a1', name: 'tr', units: '', equation: 'TREND(inp, 5, 0)' },
    ] }, { outputVariables: ['a1'] });
    expect(r.timeSeries['a1'].at(-1)).toBeGreaterThan(0);
  });
});

describe('FORECAST — trend extrapolation', () => {
  test('a flat input forecasts itself', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 'f', units: '', equation: 'FORECAST(10, 5, 3)' }] }, { outputVariables: ['a1'] });
    expect(r.timeSeries['a1'].every(v => v === 10)).toBe(true);
  });

  test('a growing input forecasts above its current value', () => {
    const r = run({ auxiliaries: [
      { id: 'inp', name: 'inp', units: '', equation: '10 + RAMP(1, 0)' },
      { id: 'a1', name: 'f', units: '', equation: 'FORECAST(inp, 5, 3)' },
    ] }, { outputVariables: ['inp', 'a1'] });
    const inp = r.timeSeries['inp'], f = r.timeSeries['a1'];
    expect(f.at(-1)).toBeGreaterThan(inp.at(-1));
  });
});

describe('NPV — running net present value', () => {
  test('at zero discount rate, NPV is the plain running integral of the stream', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 'npv', units: '', equation: 'NPV(100, 0)' }] }, { outputVariables: ['a1'] });
    expect(r.timeSeries['a1']).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
  });

  test('a positive rate discounts later contributions — hand-computed recursion matches', () => {
    const rate = 0.1, dt = 1, nSteps = 10;
    const r = run({ auxiliaries: [{ id: 'a1', name: 'npv', units: '', equation: `NPV(100, ${rate})` }] }, { outputVariables: ['a1'] });
    let acc = 0, df = 1;
    const expected = [0];
    for (let n = 0; n < nSteps; n++) {
      acc += 100 * df * dt;
      df /= (1 + rate * dt);
      expected.push(acc);
    }
    for (let i = 0; i < expected.length; i++) expect(r.timeSeries['a1'][i]).toBeCloseTo(expected[i], 10);
  });
});

describe('SAMPLE_IF_TRUE — conditional sample-and-hold', () => {
  test('holds the initial until the condition fires, then resamples while true', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 's', units: '', equation: 'SAMPLE_IF_TRUE(TIME >= 3, TIME, 99)' }] }, { stopTime: 6, outputVariables: ['a1'] });
    expect(r.timeSeries['a1']).toEqual([99, 99, 99, 3, 4, 5, 6]);
  });

  test('a condition that fires once then clears freezes the sampled value', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 's', units: '', equation: 'SAMPLE_IF_TRUE(TIME >= 3 AND TIME < 4, TIME * 10, 0)' }] }, { stopTime: 8, outputVariables: ['a1'] });
    expect(r.timeSeries['a1']).toEqual([0, 0, 0, 30, 30, 30, 30, 30, 30]);
  });

  test('is stable under RK4 sub-stepping (latch commits once per outer step)', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 's', units: '', equation: 'SAMPLE_IF_TRUE(TIME >= 3, TIME, 99)' }] }, { stopTime: 6, integrationMethod: 'rk4', outputVariables: ['a1'] });
    expect(r.timeSeries['a1']).toEqual([99, 99, 99, 3, 4, 5, 6]);
  });
});

describe('SAMPLE_ON_CHANGE — period fixing', () => {
  for (const integrationMethod of ['euler', 'rk4']) {
    test(`${integrationMethod}: samples once per period, including a key returning to an old value`, () => {
      const r = run({ auxiliaries: [{ id: 'a1', name: 's', equation: 'SAMPLE_ON_CHANGE(MODULO(INTEGER(TIME / 2), 2), TIME * 10, 99)' }] }, { stopTime: 6, integrationMethod });
      expect(r.timeSeries.a1).toEqual([99, 99, 20, 20, 40, 40, 60]);
    });
    test(`${integrationMethod}: a boundary reached by an RK sub-stage is captured at the next outer step`, () => {
      const r = run({ auxiliaries: [{ id: 'a1', name: 's', equation: 'SAMPLE_ON_CHANGE(INTEGER(TIME / 1.5), TIME * 10, 0)' }] }, { stopTime: 3, integrationMethod });
      expect(r.timeSeries.a1).toEqual([0, 0, 20, 30]);
    });
  }
  test('without an initial value, starts at the input', () => {
    const r = run({ auxiliaries: [{ id: 'a1', name: 's', equation: 'SAMPLE_ON_CHANGE(INTEGER(TIME / 2), 7 + TIME)' }] }, { stopTime: 3 });
    expect(r.timeSeries.a1).toEqual([7, 7, 9, 9]);
  });
  test('each subscript element has its own period state', () => {
    const r = run({
      subscriptRanges: [{ id: 'seg', name: 'seg', elements: ['A', 'B'] }],
      constants: [{ id: 'offset', name: 'offset', subscript: 'seg', subscripts: ['seg'], value: { A: 0, B: 1 } }],
      auxiliaries: [{ id: 'a1', name: 's', subscript: 'seg', subscripts: ['seg'], equation: 'SAMPLE_ON_CHANGE(INTEGER((TIME + offset) / 2), TIME, 99)' }],
    }, { stopTime: 3 });
    expect(r.timeSeries.a1).toEqual([{ A: 99, B: 99 }, { A: 99, B: 1 }, { A: 2, B: 1 }, { A: 2, B: 3 }]);
  });
});

describe('new samplers — seeded, in-range, sane moments', () => {
  const N = 4000;
  function draws(fn) {
    const rng = createPrng(7);
    return Array.from({ length: N }, () => fn(rng));
  }

  test('triangular stays within [min, max] with mean ≈ (min+mode+max)/3', () => {
    const vals = draws(rng => sampleTriangular(2, 5, 14, rng));
    expect(vals.every(v => v >= 2 && v <= 14)).toBe(true);
    const mean = vals.reduce((a, b) => a + b, 0) / N;
    expect(mean).toBeCloseTo((2 + 5 + 14) / 3, 0);
  });

  test('exponential is positive with mean ≈ the given mean', () => {
    const vals = draws(rng => sampleExponential(4, rng));
    expect(vals.every(v => v >= 0)).toBe(true);
    expect(vals.reduce((a, b) => a + b, 0) / N).toBeCloseTo(4, 0);
  });

  test('poisson draws are non-negative integers with mean ≈ the given mean (both regimes)', () => {
    for (const mean of [3, 50]) { // Knuth regime and normal-approximation regime
      const vals = draws(rng => samplePoisson(mean, rng));
      expect(vals.every(v => Number.isInteger(v) && v >= 0)).toBe(true);
      expect(vals.reduce((a, b) => a + b, 0) / N).toBeCloseTo(mean, mean === 3 ? 0 : -1);
    }
  });

  test('lognormal is positive with median ≈ e^mu', () => {
    const vals = draws(rng => sampleLognormal(1, 0.5, rng));
    expect(vals.every(v => v > 0)).toBe(true);
    const median = vals.slice().sort((a, b) => a - b)[N / 2];
    expect(median).toBeCloseTo(Math.exp(1), 0);
  });

  test('degenerate parameters degrade to central values, never NaN', () => {
    const rng = createPrng(1);
    expect(sampleTriangular(5, 5, 5, rng)).toBe(5);
    expect(sampleExponential(0, rng)).toBe(0);
    expect(samplePoisson(0, rng)).toBe(0);
    expect(sampleLognormal(2, 0, rng)).toBe(Math.exp(2));
  });
});

describe('stochastic builtins in equations — draw routing and deterministic fallbacks', () => {
  test('without stochastic terms, each returns its documented central value', () => {
    const r = run({ auxiliaries: [
      { id: 'a1', name: 'tri', units: '', equation: 'TRIANGULAR(2, 5, 14)' },
      { id: 'a2', name: 'ex', units: '', equation: 'EXPONENTIAL(4)' },
      { id: 'a3', name: 'po', units: '', equation: 'POISSON(3)' },
      { id: 'a4', name: 'ln', units: '', equation: 'LOGNORMAL(1, 0.5)' },
    ] }, { outputVariables: ['a1', 'a2', 'a3', 'a4'] });
    expect(r.timeSeries['a1'][0]).toBe(5);
    expect(r.timeSeries['a2'][0]).toBe(4);
    expect(r.timeSeries['a3'][0]).toBe(3);
    expect(r.timeSeries['a4'][0]).toBeCloseTo(Math.E, 10);
  });

  test('with stochastic terms under RK4, same seed → identical repeat runs (draw cache covers the new samplers)', () => {
    const model = { auxiliaries: [{ id: 'a1', name: 'tri', units: '', equation: 'TRIANGULAR(2, 5, 14)' }] };
    const cfg = { stochasticTerms: true, integrationMethod: 'rk4', outputVariables: ['a1'] };
    const a = run(model, cfg), b = run(model, cfg);
    expect(a.timeSeries['a1']).toEqual(b.timeSeries['a1']);
    // and it actually varies over time (it IS drawing)
    expect(new Set(a.timeSeries['a1']).size).toBeGreaterThan(1);
  });
});

describe('Monte Carlo distribution kinds (3E)', () => {
  test('triangular and lognormal kinds sample through sampleParameterValue', () => {
    const rng = createPrng(11);
    const tri = sampleParameterValue({ kind: 'triangular', min: 1, mode: 2, max: 6 }, rng);
    expect(tri).toBeGreaterThanOrEqual(1);
    expect(tri).toBeLessThanOrEqual(6);
    const ln = sampleParameterValue({ kind: 'lognormal', mu: 0, sigma: 0.3 }, rng);
    expect(ln).toBeGreaterThan(0);
  });
});
