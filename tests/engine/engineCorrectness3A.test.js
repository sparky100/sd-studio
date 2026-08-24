import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { createPrng, sampleNormal } from '../../src/engine/distributions.js';

// 3A regression tests — the Phase 1 engine-correctness remainder (see
// docs/reviews/2026-08/phase-3-plan.md PR 3A). Each pins a behaviour that
// was verified broken before the fix.

function run(model, config) {
  return buildModel(model, config).run();
}

const defaults = { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false };

function baseModel(overrides = {}) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { ...defaults },
    ...overrides,
  };
}

describe('CR-07 — delay/INITIAL argument errors propagate instead of coercing to 0', () => {
  test('DELAY1 with a dividing-by-zero input surfaces the division error', () => {
    const model = baseModel({
      constants: [{ id: 'c1', name: 'Capacity', units: '', value: 0 }],
      auxiliaries: [{ id: 'a1', name: 'perceived', units: '', equation: 'DELAY1(10 / Capacity, 4)' }],
    });
    expect(() => run(model, { ...defaults })).toThrow(/Division by zero/);
  });

  test('INITIAL with an argument that throws at capture time surfaces the error', () => {
    const model = baseModel({
      constants: [{ id: 'c1', name: 'z', units: '', value: 0 }],
      auxiliaries: [{ id: 'a1', name: 'base', units: '', equation: 'INITIAL(1 / z)' }],
    });
    expect(() => run(model, { ...defaults })).toThrow(/Division by zero/);
  });

  test('a healthy DELAY1 still runs (the fix removes coercion, not delays)', () => {
    const model = baseModel({
      constants: [{ id: 'c1', name: 'Capacity', units: '', value: 5 }],
      auxiliaries: [{ id: 'a1', name: 'perceived', units: '', equation: 'DELAY1(10 / Capacity, 4)' }],
    });
    const r = run(model, { ...defaults, outputVariables: ['a1'] });
    expect(r.timeSeries['a1'].every(Number.isFinite)).toBe(true);
  });
});

describe('FN-03/D3 — variable delay times track their live value', () => {
  // SMOOTH(inp, T_var): inp steps 0→10 at t=1; T_var steps 2→4 at t=5.
  // Euler recursion (delays.js createDelay1State + the integrator's
  // per-evaluation setDelayTime): level_{n+1} = level_n + dt*(inp(t_n) -
  // level_n)/T(t_n), level_0 = inp(0) = 0.
  const model = baseModel({
    auxiliaries: [
      { id: 'inp', name: 'inp', units: '', equation: 'STEP(10, 1)' },
      { id: 'tvar', name: 'T_var', units: '', equation: '2 + STEP(2, 5)' },
      { id: 'sm', name: 'smoothed', units: '', equation: 'SMOOTH(inp, T_var)' },
    ],
  });

  function replicate(frozenT) {
    let level = 0;
    const series = [level];
    for (let n = 0; n < 10; n++) {
      const t = n;
      const inp = t >= 1 ? 10 : 0;
      const T = frozenT ? 2 : (t >= 5 ? 4 : 2);
      level = level + 1 * (inp - level) / T;
      series.push(level);
    }
    return series;
  }

  test('output follows the hand-computed recursion with the CHANGING T', () => {
    const r = run(model, { ...defaults, outputVariables: ['sm'] });
    const expected = replicate(false);
    for (let i = 0; i < expected.length; i++) {
      expect(r.timeSeries['sm'][i]).toBeCloseTo(expected[i], 10);
    }
  });

  test('and diverges from the old frozen-T behaviour once T changes', () => {
    const r = run(model, { ...defaults, outputVariables: ['sm'] });
    const frozen = replicate(true);
    expect(r.timeSeries['sm'].at(-1)).not.toBeCloseTo(frozen.at(-1), 5);
  });
});

describe('FN-03 — DELAY_FIXED delay-time drift warns instead of silently freezing', () => {
  test('a changing T on DELAY_FIXED pushes one warning naming the captured value', () => {
    const model = baseModel({
      auxiliaries: [
        { id: 'tvar', name: 'T_var', units: '', equation: '2 + STEP(2, 5)' },
        { id: 'df', name: 'piped', units: '', equation: 'DELAY_FIXED(10, T_var, 0)' },
      ],
    });
    const r = run(model, { ...defaults, outputVariables: ['df'] });
    const drift = r.warnings.filter(w => w.includes('DELAY_FIXED: delay time changed'));
    expect(drift).toHaveLength(1);
  });

  test('a constant T on DELAY_FIXED warns nothing', () => {
    const model = baseModel({
      auxiliaries: [{ id: 'df', name: 'piped', units: '', equation: 'DELAY_FIXED(10, 2, 0)' }],
    });
    const r = run(model, { ...defaults, outputVariables: ['df'] });
    expect(r.warnings.some(w => w.includes('DELAY_FIXED: delay time changed'))).toBe(false);
  });
});

describe('FN-03/ADR-002 — Euler-advanced delays under RK4 are surfaced as a run warning', () => {
  const delayModel = () => baseModel({
    auxiliaries: [{ id: 'a1', name: 'sm', units: '', equation: 'SMOOTH(10, 4)' }],
  });

  test('RK4 + a delay → exactly one warning', () => {
    const r = run(delayModel(), { ...defaults, integrationMethod: 'rk4' });
    expect(r.warnings.filter(w => w.includes('advance by Euler steps even under RK4'))).toHaveLength(1);
  });

  test('Euler + a delay → no warning', () => {
    const r = run(delayModel(), { ...defaults });
    expect(r.warnings.some(w => w.includes('advance by Euler steps'))).toBe(false);
  });

  test('RK4 with no delays → no warning', () => {
    const model = baseModel({
      auxiliaries: [{ id: 'a1', name: 'plain', units: '', equation: '2 + 2' }],
    });
    const r = run(model, { ...defaults, integrationMethod: 'rk4' });
    expect(r.warnings.some(w => w.includes('advance by Euler steps'))).toBe(false);
  });
});

describe('CR-10 — stochastic draws frozen across RK4 sub-stages', () => {
  // A pure noise-integrator: flow = NORMAL(0, 1) into a stock. With draws
  // frozen per outer step, k1..k4 all see the SAME draw, so RK4's combine
  // (dt/6)(k1+2k2+2k3+k4) reduces to dt*draw — the stock is exactly the
  // running sum of one draw per step times dt, reproducible in closed form
  // from the same seeded PRNG. Before the fix each sub-stage drew fresh
  // noise, making the trajectory depend on integrator internals.
  const seed = 1234;
  const dt = 0.5;
  const stopTime = 5;
  const model = () => baseModel({
    stocks: [{ id: 's1', name: 'W', units: '', initialEquation: '0', nonNegative: false }],
    flows: [{ id: 'f1', name: 'noise', units: '', equation: 'NORMAL(0, 1)', sourceStockId: null, destStockId: 's1', biflow: true }],
    experimentDefaults: { ...defaults, dt, stopTime, seed, stochasticTerms: true, integrationMethod: 'rk4' },
  });

  test('RK4 trajectory equals the closed-form cumulative sum of per-step draws', () => {
    const r = run(model(), { dt, stopTime, seed, stochasticTerms: true, integrationMethod: 'rk4', outputVariables: ['s1'] });
    const rng = createPrng(seed);
    const nSteps = Math.round(stopTime / dt);
    let acc = 0;
    const expected = [0];
    for (let n = 0; n < nSteps; n++) {
      acc += dt * sampleNormal(0, 1, rng);
      expected.push(acc);
    }
    for (let i = 0; i < expected.length; i++) {
      expect(r.timeSeries['s1'][i]).toBeCloseTo(expected[i], 10);
    }
  });

  test('same seed → bit-identical repeat run', () => {
    const cfg = { dt, stopTime, seed, stochasticTerms: true, integrationMethod: 'rk4', outputVariables: ['s1'] };
    const a = run(model(), cfg);
    const b = run(model(), cfg);
    expect(a.timeSeries['s1']).toEqual(b.timeSeries['s1']);
  });

  test('Euler stochastic runs are unchanged in shape: one draw per step', () => {
    const r = run(model(), { dt, stopTime, seed, stochasticTerms: true, integrationMethod: 'euler', outputVariables: ['s1'] });
    const rng = createPrng(seed);
    const nSteps = Math.round(stopTime / dt);
    let acc = 0;
    const expected = [0];
    for (let n = 0; n < nSteps; n++) {
      acc += dt * sampleNormal(0, 1, rng);
      expected.push(acc);
    }
    for (let i = 0; i < expected.length; i++) {
      expect(r.timeSeries['s1'][i]).toBeCloseTo(expected[i], 10);
    }
  });
});
