import { describe, test, expect } from 'vitest';
import { nelderMead, computeCalibrationPayoff, calibrateModel } from '../../src/engine/calibrate.js';

describe('nelderMead — generic numeric optimiser', () => {
  test('recovers the minimum of a known quadratic (x-3)^2 + (y+2)^2', () => {
    const f = ([x, y]) => (x - 3) ** 2 + (y + 2) ** 2;
    const { x, f: fval, converged } = nelderMead(f, [0, 0], { maxEvaluations: 300 });
    expect(converged).toBe(true);
    expect(x[0]).toBeCloseTo(3, 1);
    expect(x[1]).toBeCloseTo(-2, 1);
    expect(fval).toBeLessThan(1e-4);
  });

  test('a 1-D minimum is found too', () => {
    // A single-run 1-D simplex (just 2 points) has less room to explore
    // than 2-D+ and can settle slightly short of exact — calibrateModel's
    // own multi-restart wrapper is what handles that in practice (see the
    // self-recovery tests below); this pins the single-run primitive's
    // realistic precision, not an idealised one.
    const f = ([x]) => (x - 7) ** 2;
    const { x } = nelderMead(f, [0], { maxEvaluations: 200 });
    expect(x[0]).toBeCloseTo(7, 0);
  });

  test('never exceeds maxEvaluations', () => {
    const f = ([x, y]) => (x - 100) ** 2 + (y - 100) ** 2; // far from start, would need many evals to fully converge
    const { evaluations } = nelderMead(f, [0, 0], { maxEvaluations: 50 });
    expect(evaluations).toBeLessThanOrEqual(50);
  });

  test('an honest non-convergence: reports converged=false when the budget runs out first', () => {
    const f = ([x, y]) => (x - 1000) ** 2 + (y - 1000) ** 2;
    const { converged } = nelderMead(f, [0, 0], { maxEvaluations: 3 }); // nowhere near enough to settle
    expect(converged).toBe(false);
  });

  test('isCancelled stops the search early, well under maxEvaluations', () => {
    let calls = 0;
    const f = ([x]) => { calls++; return (x - 5) ** 2; };
    const { evaluations } = nelderMead(f, [0], { maxEvaluations: 500, isCancelled: () => calls > 5 });
    expect(evaluations).toBeLessThan(20);
  });

  test('a zero-dimensional point returns immediately without throwing', () => {
    const { x, evaluations } = nelderMead(() => 42, []);
    expect(x).toEqual([]);
    expect(evaluations).toBe(1);
  });
});

describe('computeCalibrationPayoff — per-target normalisation', () => {
  test('a target with a huge observed range contributes far less than one with a tiny range, at equal raw rmse', () => {
    const comparisons = [
      { rmse: 10, points: [{ observed: 0 }, { observed: 1000 }] }, // range 1000 -> normalised 0.01
      { rmse: 10, points: [{ observed: 0 }, { observed: 1 }] },    // range 1    -> normalised 10
    ];
    expect(computeCalibrationPayoff(comparisons)).toBeCloseTo((0.01 + 10) / 2, 6);
  });

  test('a degenerate (flat) target falls back to raw rmse instead of dividing by zero', () => {
    const comparisons = [{ rmse: 2, points: [{ observed: 5 }, { observed: 5 }] }];
    expect(computeCalibrationPayoff(comparisons)).toBe(2);
  });

  test('no comparisons at all is a worst-possible (Infinity) payoff, not zero', () => {
    expect(computeCalibrationPayoff([])).toBe(Infinity);
  });
});

// Self-recovery: the standard calibration test — generate "observed" data
// from KNOWN parameter values, start the search from wrong guesses, verify
// it recovers values close to the ones that generated the data.
function linearModel(guessA, guessB) {
  return {
    stocks: [], flows: [],
    auxiliaries: [{ id: 'y', name: 'y', units: '', equation: 'a * TIME + b' }],
    constants: [{ id: 'ca', name: 'a', units: '', value: guessA, min: 0, max: 10 }, { id: 'cb', name: 'b', units: '', value: guessB, min: 0, max: 20 }],
    tableFunctions: [], causalLinks: [], goals: [],
    evidence: [{ id: 'ev1', type: 'data', dataPoints: [{ time: 0, value: 10 }, { time: 1, value: 13 }, { time: 2, value: 16 }, { time: 3, value: 19 }, { time: 4, value: 22 }] }], // y = 3*TIME + 10
    backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'variable', targetId: 'y' }],
    referenceModes: [],
    experimentDefaults: {},
  };
}
const CONFIG = { stopTime: 4, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['y'] };

describe('calibrateModel — self-recovery on a synthetic model', () => {
  test('recovers a=3, b=10 from wrong starting guesses within tolerance', () => {
    const model = linearModel(1, 1); // wrong guesses
    const result = calibrateModel(model, [{ id: 'ca', min: 0, max: 10 }, { id: 'cb', min: 0, max: 20 }], CONFIG, { seed: 42, maxEvaluations: 400, restarts: 3 });
    expect(result.bestParams.ca).toBeCloseTo(3, 0);
    expect(result.bestParams.cb).toBeCloseTo(10, 0);
    expect(result.payoff).toBeLessThan(0.05);
    expect(result.evaluations).toBeLessThanOrEqual(400);
  });

  test('bounds are respected — the recovered value never leaves [min, max] even with a tight bound', () => {
    const model = linearModel(1, 1);
    const result = calibrateModel(model, [{ id: 'ca', min: 0, max: 2 }, { id: 'cb', min: 0, max: 20 }], CONFIG, { seed: 42, maxEvaluations: 200, restarts: 2 });
    expect(result.bestParams.ca).toBeGreaterThanOrEqual(0);
    expect(result.bestParams.ca).toBeLessThanOrEqual(2); // true optimum (a=3) is outside this bound
  });

  test('the cancel flag stops the search cleanly, well under the evaluation cap', () => {
    const model = linearModel(1, 1);
    let calls = 0;
    const result = calibrateModel(model, [{ id: 'ca', min: 0, max: 10 }, { id: 'cb', min: 0, max: 20 }], CONFIG, {
      seed: 42, maxEvaluations: 500, restarts: 3,
      onProgress: () => { calls++; },
      isCancelled: () => calls > 10,
    });
    expect(result.evaluations).toBeLessThan(100);
  });

  test('no parameters selected returns an empty result, not a crash', () => {
    const model = linearModel(1, 1);
    const result = calibrateModel(model, [], CONFIG);
    expect(result.bestParams).toEqual({});
    expect(result.payoff).toBe(Infinity);
  });

  test('a subscripted empirical target is reported as skipped, never silently scored as a perfect fit', () => {
    const model = linearModel(1, 1);
    model.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['North', 'South'] }];
    model.auxiliaries.push({ id: 'y2', name: 'y2', units: '', subscripts: ['region'], equation: '0' });
    model.evidence.push({ id: 'ev2', type: 'data', dataPoints: [{ time: 0, value: 1 }] });
    model.backingLinks.push({ id: 'bl2', recordType: 'evidence', recordId: 'ev2', targetType: 'variable', targetId: 'y2' });
    const result = calibrateModel(model, [{ id: 'ca', min: 0, max: 10 }, { id: 'cb', min: 0, max: 20 }], CONFIG, { seed: 42, maxEvaluations: 100, restarts: 2 });
    expect(result.subscriptedTargetsSkipped).toEqual(['y2']);
  });

  test('a parameter combination that pushes the model toward degenerate values never crashes the whole search', () => {
    // A divisor parameter that can hit exactly 0 within its own bounds --
    // JS division doesn't throw (produces Infinity), but the resulting
    // Infinity-valued rmse must still flow through to a finite-or-Infinity
    // payoff, not an unhandled exception, and the search must still return.
    const m = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'y', name: 'y', units: '', equation: '10 / k' }],
      constants: [{ id: 'ck', name: 'k', units: '', value: 1, min: -1, max: 1 }],
      tableFunctions: [], causalLinks: [], goals: [],
      evidence: [{ id: 'ev1', type: 'data', dataPoints: [{ time: 0, value: 5 }] }],
      backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'variable', targetId: 'y' }],
      referenceModes: [], experimentDefaults: {},
    };
    expect(() => calibrateModel(m, [{ id: 'ck', min: -1, max: 1 }], { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['y'] }, { seed: 1, maxEvaluations: 50, restarts: 1 })).not.toThrow();
  });
});
