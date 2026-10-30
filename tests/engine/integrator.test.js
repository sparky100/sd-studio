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

  // 3C (D8): the conservation-safe constraint now limits outflows BEFORE
  // integration, so the same overdraw scenario produces the constraint
  // warning (once, deduped) and the old post-hoc clamp — kept only as a
  // float-dust backstop — no longer fires at all.
  test('overdraining the same stock across many steps produces exactly one conservation warning, and no post-hoc clamp warning', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '10', nonNegative: true }],
      flows: [{ id: 'f1', name: 'outflow', units: '', equation: '20', sourceStockId: 's1', destStockId: null, biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 5, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 5, dt: 0.25, integrationMethod: 'euler', outputVariables: ['s1'] });
    const result = m.run();
    expect(result.warnings.filter(w => w.includes('outflows were limited'))).toHaveLength(1);
    expect(result.warnings.filter(w => w.includes('clamped at zero'))).toHaveLength(0);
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

describe('Integrator — DELAY1 nested inside an expression (regression: used to silently evaluate to NaN)', () => {
  function delayModel(equation, integrationMethod = 'euler') {
    return buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation, sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 5, dt: 0.5, integrationMethod, warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 5, dt: 0.5, integrationMethod, outputVariables: ['s1'] });
  }

  test("flow '2 * DELAY1(10, 3)' stays finite and matches the same delay split into its own auxiliary (workaround for the old bug)", () => {
    const nested = delayModel('2 * DELAY1(10, 3)').run();
    for (const v of nested.timeSeries['s1']) expect(Number.isFinite(v)).toBe(true);
    expect(nested.warnings).toEqual([]);

    // Same underlying delay state either way (input=10, T=3), just
    // multiplied by 2 outside the DELAY1 call instead of inside it — the
    // two stock trajectories should match exactly.
    const workaround = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation: '2 * raw', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [{ id: 'a1', name: 'raw', units: '', equation: 'DELAY1(10, 3)' }],
      constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 5, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 5, dt: 0.5, integrationMethod: 'euler', outputVariables: ['s1'] }).run();

    expect(nested.timeSeries['s1']).toEqual(workaround.timeSeries['s1']);
  });

  test("flow 'MAX(DELAY1(10, 3), 0)' — delay nested inside a builtin's argument list — also resolves correctly instead of NaN", () => {
    const result = delayModel('MAX(DELAY1(10, 3), 0)').run();
    for (const v of result.timeSeries['s1']) expect(Number.isFinite(v)).toBe(true);
  });

  test('RK4 gives the same nested-delay result as Euler resolves cleanly too (no NaN under either integrator)', () => {
    const result = delayModel('2 * DELAY1(10, 3)', 'rk4').run();
    for (const v of result.timeSeries['s1']) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('Integrator — delay initial value (Vensim/Stella semantics)', () => {
  // Regression: delays used to hard-initialise to 0 regardless of the
  // input's own starting value, so a delay wrapped directly around an
  // already-steady input showed a spurious ramp-up transient instead of
  // starting at equilibrium.
  test('DELAY1 around a constant input starts at that value, not 0', () => {
    const result = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation: 'DELAY1(10, 3)', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 5, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['f1'] },
    }, { stopTime: 5, dt: 0.5, integrationMethod: 'euler', outputVariables: ['f1'] }).run();
    // No ramp-up: every sample is already 10, including the very first.
    for (const v of result.timeSeries['f1']) expect(v).toBeCloseTo(10, 8);
  });

  test("DELAY_FIXED's third argument sets the initial buffer value instead of being ignored", () => {
    const result = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation: 'DELAY_FIXED(20, 2, 100)', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 1, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['f1'] },
    }, { stopTime: 1, dt: 0.5, integrationMethod: 'euler', outputVariables: ['f1'] }).run();
    // Buffer starts at the explicit initial (100), not the input (20) and
    // not 0 — the 2-time-unit delay hasn't elapsed yet within this 1-unit run.
    expect(result.timeSeries['f1'][0]).toBeCloseTo(100, 8);
  });

  test('DELAY_FIXED without a third argument falls back to the input value, not 0', () => {
    const result = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation: 'DELAY_FIXED(20, 2)', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 1, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['f1'] },
    }, { stopTime: 1, dt: 0.5, integrationMethod: 'euler', outputVariables: ['f1'] }).run();
    expect(result.timeSeries['f1'][0]).toBeCloseTo(20, 8);
  });
});

describe('Integrator — delay state keyed stably across evaluations (regression: CR-11)', () => {
  // Delay/INITIAL state used to be keyed by a counter that incremented as
  // each call site was REACHED during a fully-eager evaluation — correct
  // only because nothing ever skipped evaluating part of an equation. Once
  // IF_THEN_ELSE became lazy (only evaluating its taken branch), an earlier
  // variable's delay call being conditionally skipped on some steps but not
  // others would shift that shared counter, and since a LATER variable's
  // own (unconditional, unrelated) delay call's key was built from the SAME
  // counter, it would silently land on a DIFFERENT internal key exactly
  // when the earlier variable's branch flipped — creating a brand new,
  // freshly-initialized delay state out of nowhere and discarding
  // whatever the real one had already accumulated. Delay-call indices are
  // now assigned once at parse time (equations.js's createParser), immune
  // to which branches happen to execute.
  test("an unrelated variable's own delay trajectory is unaffected by an earlier variable's gated delay call turning on/off — same result with or without that earlier variable existing at all", () => {
    // 'tracked' has NO dependency on 'gate' whatsoever, so its trajectory
    // MUST be bit-identical whether or not 'gate' exists in the model at
    // all — that's the actual invariant a key collision would violate
    // (gate's delay call toggling on/off would shift the shared counter
    // 'tracked' happened to land on, silently resetting its state). Uses a
    // moving target (50 + TIME), not a constant, so a reset-to-current-
    // input is numerically visible instead of hiding behind an
    // already-at-equilibrium value.
    function buildWith(includeGate) {
      const auxiliaries = includeGate
        ? [
            { id: 'gate', name: 'gate', units: '', equation: 'IF_THEN_ELSE(TIME < 3, DELAY1(100, 1), 0)' },
            { id: 'tracked', name: 'tracked', units: '', equation: 'DELAY1(50 + TIME, 4)' },
          ]
        : [{ id: 'tracked', name: 'tracked', units: '', equation: 'DELAY1(50 + TIME, 4)' }];
      return buildModel({
        stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
        auxiliaries,
        flows: [{ id: 'f1', name: 'inflow', units: '', equation: '0', sourceStockId: null, destStockId: 's1', biflow: false }],
        constants: [], tableFunctions: [], causalLinks: [], goals: [],
        experimentDefaults: { stopTime: 8, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['tracked'] },
      }, { stopTime: 8, dt: 0.5, integrationMethod: 'euler', outputVariables: ['tracked'] }).run();
    }
    const withGate = buildWith(true).timeSeries['tracked'];
    const withoutGate = buildWith(false).timeSeries['tracked'];
    for (let i = 0; i < withGate.length; i++) {
      expect(withGate[i]).toBeCloseTo(withoutGate[i], 8);
    }
  });

  test('two different delay calls in the two branches of one IF_THEN_ELSE each keep independent, correctly-initialised state', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{
        id: 'f1', name: 'inflow', units: '',
        equation: 'IF_THEN_ELSE(TIME < 3, DELAY1(10, 1), DELAY1(20, 1))',
        sourceStockId: null, destStockId: 's1', biflow: false,
      }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 6, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['f1'] },
    }, { stopTime: 6, dt: 0.5, integrationMethod: 'euler', outputVariables: ['f1'] });
    const result = m.run();
    // Each branch's DELAY1 initialises to ITS OWN input (10 vs 20) the
    // first time IT is reached, not corrupted by the other branch's calls
    // sharing a drifted key.
    expect(result.timeSeries['f1'][0]).toBeCloseTo(10, 8); // TIME=0, first branch
    const lastIdx = result.timeSeries['f1'].length - 1;
    expect(result.timeSeries['f1'][lastIdx]).toBeCloseTo(20, 8); // TIME=6, second branch, long since relaxed
  });
});

describe('Integrator — non-finite guard', () => {
  test('a flow/aux equation that evaluates to NaN throws a clear, variable-named error instead of silently propagating', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'bad_flow', units: '', equation: '0/0', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 1, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 1, dt: 0.5, integrationMethod: 'euler', outputVariables: ['s1'] });
    // '0/0' actually throws its own "Division by zero" error before reaching
    // the finite-value guard — use SQRT of a negative aux to reach a value
    // that's non-finite (NaN) *without* throwing during evaluation itself.
    expect(() => m.run()).toThrow(/Division by zero/);
  });

  test('SQRT of a negative value produces NaN, which the guard catches with a variable name and simulation time', () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '-4', nonNegative: false }],
      flows: [{ id: 'f1', name: 'sqrt_flow', units: '', equation: 'SQRT(S)', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 1, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 1, dt: 0.5, integrationMethod: 'euler', outputVariables: ['s1'] });
    expect(() => m.run()).toThrow(/'sqrt_flow' evaluated to NaN at TIME=0/);
  });

  test("a stock's own initial equation evaluating to NaN is caught before the run starts, not silently seeded as NaN", () => {
    const m = buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: 'SQRT(-4)', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 1, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 1, dt: 0.5, integrationMethod: 'euler', outputVariables: ['s1'] });
    expect(() => m.run()).toThrow(/Stock 'S' initial equation evaluated to NaN/);
  });
});

describe('Integrator — DT/stopTime guard (regression: DT=0 hung the step loop forever)', () => {
  function tinyModel(overrideConfig) {
    return buildModel({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'inflow', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 10, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] },
    }, { stopTime: 10, dt: 0.5, integrationMethod: 'euler', outputVariables: ['s1'], ...overrideConfig });
  }

  // Math.round(stopTime / 0) === Infinity, and the step loop's own
  // termination condition is `step <= nSteps` — with dt=0 that never
  // becomes false, so before this guard the run hung the worker forever
  // instead of failing. Scenario/sensitivity/Monte Carlo overrides reach
  // runModel's config with no re-validation (see buildModel in index.js),
  // so this can't be caught by form-level validation alone.
  test('dt = 0 throws immediately instead of hanging', () => {
    expect(() => tinyModel({ dt: 0 }).run()).toThrow(/DT must be a positive, finite number/);
  });

  test('negative dt throws', () => {
    expect(() => tinyModel({ dt: -0.5 }).run()).toThrow(/DT must be a positive, finite number/);
  });

  test('non-finite dt throws', () => {
    expect(() => tinyModel({ dt: Infinity }).run()).toThrow(/DT must be a positive, finite number/);
    expect(() => tinyModel({ dt: NaN }).run()).toThrow(/DT must be a positive, finite number/);
  });

  test('non-finite stopTime throws', () => {
    expect(() => tinyModel({ stopTime: Infinity }).run()).toThrow(/Stop time must be a finite number/);
  });
});

describe('Integrator — regression: "Predator-Prey with Delayed Feedback" model', () => {
  // The exact model a user reported as producing NaN for the whole 100-year
  // run: predator_birth = predator_efficiency * DELAY1(predation_rate *
  // prey * predator, predator_reproduction_delay) — a DELAY1 call nested
  // inside a multiplication. Before the fix, predator_birth (and therefore
  // predator and prey) went NaN on the very first evaluation, at TIME=0,
  // regardless of integrator or step size.
  const delayedPredatorPreyModel = {
    flows: [
      { id: 'prey_birth', name: 'prey_birth', units: 'individuals/year', biflow: false, equation: 'prey_growth_rate * prey', destStockId: 'prey', sourceStockId: null },
      { id: 'prey_death', name: 'prey_death', units: 'individuals/year', biflow: false, equation: 'predation_rate * prey * predator', destStockId: null, sourceStockId: 'prey' },
      { id: 'predator_birth', name: 'predator_birth', units: 'individuals/year', biflow: false, equation: 'predator_efficiency * DELAY1(predation_rate * prey * predator, predator_reproduction_delay)', destStockId: 'predator', sourceStockId: null },
      { id: 'predator_death', name: 'predator_death', units: 'individuals/year', biflow: false, equation: 'predator_mortality_rate * predator', destStockId: null, sourceStockId: 'predator' },
    ],
    goals: [],
    stocks: [
      { id: 'prey', name: 'prey', units: 'individuals', nonNegative: true, initialEquation: '1000' },
      { id: 'predator', name: 'predator', units: 'individuals', nonNegative: true, initialEquation: '50' },
    ],
    constants: [
      { id: 'prey_growth_rate', name: 'prey_growth_rate', units: '1/year', value: 0.5 },
      { id: 'predation_rate', name: 'predation_rate', units: '1/(individual*year)', value: 0.005 },
      { id: 'predator_efficiency', name: 'predator_efficiency', units: '1/individual', value: 0.1 },
      { id: 'predator_mortality_rate', name: 'predator_mortality_rate', units: '1/year', value: 0.2 },
      { id: 'predator_reproduction_delay', name: 'predator_reproduction_delay', units: 'year', value: 2 },
    ],
    auxiliaries: [],
    causalLinks: [],
    tableFunctions: [],
    experimentDefaults: { dt: 0.25, seed: null, stopTime: 100, warmupPeriod: 0, outputVariables: ['prey', 'predator'], stochasticTerms: false, integrationMethod: 'RK4' },
    name: 'Predator-Prey with Delayed Feedback',
  };

  test('runs the full 100-year stopTime with every recorded prey/predator value finite', () => {
    const m = buildModel(delayedPredatorPreyModel, delayedPredatorPreyModel.experimentDefaults);
    const result = m.run();
    expect(result.timeSeries.prey.length).toBeGreaterThan(0);
    for (const v of result.timeSeries.prey) expect(Number.isFinite(v)).toBe(true);
    for (const v of result.timeSeries.predator) expect(Number.isFinite(v)).toBe(true);
    // No warning should ever mention NaN/Infinity — a nonNegative clamp
    // warning is fine (this model's unbounded prey growth can legitimately
    // crash a population to 0 within 100 years), NaN contamination is not.
    for (const w of result.warnings) expect(w).not.toMatch(/NaN|Infinity/);
  });

  test('predator_birth (the flow with the nested DELAY1 call) is finite from the very first step', () => {
    const m = buildModel(
      { ...delayedPredatorPreyModel, experimentDefaults: { ...delayedPredatorPreyModel.experimentDefaults, outputVariables: ['prey', 'predator', 'predator_birth'] } },
      { ...delayedPredatorPreyModel.experimentDefaults, outputVariables: ['prey', 'predator', 'predator_birth'] }
    );
    const result = m.run();
    for (const v of result.timeSeries.predator_birth) expect(Number.isFinite(v)).toBe(true);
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

  test('the error names the actual loop as a path, not every unresolved downstream variable', () => {
    const auxs = [
      { id: 'a', name: 'price', equation: 'demand * 2' },
      { id: 'b', name: 'demand', equation: 'price + 1' },
      { id: 'c', name: 'downstream', equation: 'price * 3' }, // depends on the loop but is not in it
    ];
    let err;
    try { topologicalSort(auxs, [], []); } catch (e) { err = e; }
    expect(err).toBeTruthy();
    expect(err.cycles).toHaveLength(1);
    expect(err.cycles[0].slice().sort()).toEqual(['demand', 'price']);
    expect(err.message).toMatch(/price → demand → price|demand → price → demand/);
    expect(err.message).not.toContain('downstream');
    expect(err.message).toContain('Every feedback loop must pass through a stock');
  });

  test('a loop closed only through SMOOTH is still circular (delays do not break it) and says so', () => {
    const auxs = [
      { id: 'a', name: 'price', equation: 'SMOOTH(target, 2)' },
      { id: 'b', name: 'target', equation: '10 / price' },
    ];
    expect(() => topologicalSort(auxs, [], [])).toThrow(/SMOOTH, DELAY and other delay functions do not break a loop/);
  });

  test('independent loops are each reported (up to a cap)', () => {
    const auxs = [
      { id: 'a1', name: 'a1', equation: 'a2' }, { id: 'a2', name: 'a2', equation: 'a1' },
      { id: 'b1', name: 'b1', equation: 'b2' }, { id: 'b2', name: 'b2', equation: 'b1' },
    ];
    let err;
    try { topologicalSort(auxs, [], []); } catch (e) { err = e; }
    expect(err.cycles).toHaveLength(2);
    expect(err.message).toContain('(1)');
    expect(err.message).toContain('(2)');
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

describe('runModel onProgress', () => {
  const model = {
    stocks: [{ id: 's', name: 'S', initialEquation: '1', nonNegative: false }],
    flows: [{ id: 'g', name: 'Growth', equation: 'S * 0.1', destStockId: 's', sourceStockId: null, biflow: false }],
    auxiliaries: [], constants: [], tableFunctions: [],
  };
  for (const integrationMethod of ['rk4', 'euler']) {
    test(`${integrationMethod}: reports about every 1% and ends at the total, results unchanged`, () => {
      const calls = [];
      const config = { stopTime: 10, dt: 0.01, integrationMethod };
      const withProgress = runModel(model, { ...config, onProgress: (done, total) => calls.push([done, total]) });
      const without = runModel(model, config);
      expect(withProgress.timeSeries).toEqual(without.timeSeries);
      expect(calls.length).toBeGreaterThanOrEqual(100);
      expect(calls.length).toBeLessThanOrEqual(102);
      expect(calls.every(([, total]) => total === 1000)).toBe(true);
      expect(calls.at(-1)).toEqual([1000, 1000]);
      for (let i = 1; i < calls.length; i++) expect(calls[i][0]).toBeGreaterThanOrEqual(calls[i - 1][0]);
    });
  }
});
