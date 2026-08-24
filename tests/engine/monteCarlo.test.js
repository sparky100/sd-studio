import { describe, test, expect } from 'vitest';
import { createPrng } from '../../src/engine/distributions.js';
import { sampleParameterValue, buildMonteCarloRuns, computePercentileBands } from '../../src/engine/monteCarlo.js';

describe('sampleParameterValue', () => {
  test('uniform draws land within [min, max]', () => {
    const rng = createPrng(1);
    for (let i = 0; i < 50; i++) {
      const v = sampleParameterValue({ kind: 'uniform', min: 10, max: 20 }, rng);
      expect(v).toBeGreaterThanOrEqual(10);
      expect(v).toBeLessThanOrEqual(20);
    }
  });

  test('normal draws are centered near mean over many samples', () => {
    const rng = createPrng(1);
    const n = 2000;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += sampleParameterValue({ kind: 'normal', mean: 5, stddev: 1 }, rng);
    expect(sum / n).toBeGreaterThan(4.7);
    expect(sum / n).toBeLessThan(5.3);
  });

  test('throws on an unknown distribution kind', () => {
    expect(() => sampleParameterValue({ kind: 'exponential' }, createPrng(1))).toThrow(/Unknown distribution kind/);
  });
});

describe('buildMonteCarloRuns', () => {
  const model = { constants: [{ id: 'a', name: 'A', value: 1 }], stocks: [] };
  const paramSpecs = [{ id: 'a', name: 'A', distribution: { kind: 'uniform', min: 0, max: 10 } }];

  test('builds exactly nRuns runs, each with an applied override', () => {
    const { runs } = buildMonteCarloRuns(paramSpecs, model, { dt: 0.25 }, 5, 42);
    expect(runs).toHaveLength(5);
    for (const r of runs) {
      const v = r.modelJson.constants[0].value;
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(10);
      expect(r.config).toEqual({ dt: 0.25 });
      expect(r.label).toMatch(/^Run \d+ \(A=/);
    }
  });

  test('the same seed reproduces the exact same run list byte-for-byte', () => {
    const { runs: runsA } = buildMonteCarloRuns(paramSpecs, model, {}, 10, 7);
    const { runs: runsB } = buildMonteCarloRuns(paramSpecs, model, {}, 10, 7);
    expect(runsA.map(r => r.modelJson.constants[0].value)).toEqual(runsB.map(r => r.modelJson.constants[0].value));
  });

  test('different seeds produce different draws', () => {
    const { runs: runsA } = buildMonteCarloRuns(paramSpecs, model, {}, 10, 7);
    const { runs: runsB } = buildMonteCarloRuns(paramSpecs, model, {}, 10, 8);
    expect(runsA.map(r => r.modelJson.constants[0].value)).not.toEqual(runsB.map(r => r.modelJson.constants[0].value));
  });

  test('every listed parameter is drawn independently on every run (joint sampling)', () => {
    const twoParamSpecs = [
      { id: 'a', name: 'A', distribution: { kind: 'uniform', min: 0, max: 10 } },
      { id: 'b', name: 'B', distribution: { kind: 'uniform', min: 100, max: 200 } },
    ];
    const twoParamModel = { constants: [{ id: 'a', name: 'A', value: 1 }, { id: 'b', name: 'B', value: 150 }], stocks: [] };
    const { runs } = buildMonteCarloRuns(twoParamSpecs, twoParamModel, {}, 3, 42);
    for (const r of runs) {
      const aVal = r.modelJson.constants.find(c => c.id === 'a').value;
      const bVal = r.modelJson.constants.find(c => c.id === 'b').value;
      expect(aVal).toBeGreaterThanOrEqual(0);
      expect(aVal).toBeLessThanOrEqual(10);
      expect(bVal).toBeGreaterThanOrEqual(100);
      expect(bVal).toBeLessThanOrEqual(200);
    }
  });

  test('draws are returned structurally, matching each run\'s actual override', () => {
    const { runs, draws } = buildMonteCarloRuns(paramSpecs, model, {}, 5, 3);
    expect(draws).toHaveLength(5);
    for (let i = 0; i < 5; i++) {
      expect(draws[i].a).toBe(runs[i].modelJson.constants[0].value);
    }
  });

  test('draws returned structurally still produce identical runs to the label-only path (no behaviour change from adding draws)', () => {
    const { runs: runsA, draws } = buildMonteCarloRuns(paramSpecs, model, {}, 8, 99);
    const { runs: runsB } = buildMonteCarloRuns(paramSpecs, model, {}, 8, 99);
    expect(runsA.map(r => r.label)).toEqual(runsB.map(r => r.label));
    expect(runsA.map(r => r.modelJson.constants[0].value)).toEqual(runsB.map(r => r.modelJson.constants[0].value));
    // and the structural draws agree with what actually landed in the model
    expect(draws.map(d => d.a)).toEqual(runsA.map(r => r.modelJson.constants[0].value));
  });
});

describe('buildMonteCarloRuns — Latin Hypercube Sampling (4F)', () => {
  const model = { constants: [{ id: 'a', name: 'A', value: 1 }], stocks: [] };
  const paramSpecs = [{ id: 'a', name: 'A', distribution: { kind: 'uniform', min: 0, max: 10 } }];

  test('each parameter\'s draws hit every stratum exactly once (stratified marginals)', () => {
    const nRuns = 20;
    const { draws } = buildMonteCarloRuns(paramSpecs, model, {}, nRuns, 42, { sampling: 'lhs' });
    const values = draws.map(d => d.a).sort((x, y) => x - y);
    const strataWidth = 10 / nRuns;
    for (let i = 0; i < nRuns; i++) {
      expect(values[i]).toBeGreaterThanOrEqual(i * strataWidth);
      expect(values[i]).toBeLessThanOrEqual((i + 1) * strataWidth);
    }
  });

  test('two independent parameters are each stratified on their OWN marginal, not jointly coupled', () => {
    const specs = [
      { id: 'a', name: 'A', distribution: { kind: 'uniform', min: 0, max: 10 } },
      { id: 'b', name: 'B', distribution: { kind: 'uniform', min: 100, max: 200 } },
    ];
    const twoParamModel = { constants: [{ id: 'a', name: 'A', value: 1 }, { id: 'b', name: 'B', value: 150 }], stocks: [] };
    const nRuns = 15;
    const { draws } = buildMonteCarloRuns(specs, twoParamModel, {}, nRuns, 7, { sampling: 'lhs' });
    const aVals = draws.map(d => d.a).sort((x, y) => x - y);
    const bVals = draws.map(d => d.b).sort((x, y) => x - y);
    const aStrata = 10 / nRuns, bStrata = 100 / nRuns;
    for (let i = 0; i < nRuns; i++) {
      expect(aVals[i]).toBeGreaterThanOrEqual(i * aStrata);
      expect(aVals[i]).toBeLessThanOrEqual((i + 1) * aStrata);
      expect(bVals[i]).toBeGreaterThanOrEqual(100 + i * bStrata);
      expect(bVals[i]).toBeLessThanOrEqual(100 + (i + 1) * bStrata);
    }
  });

  test('the same seed reproduces the exact same LHS run list byte-for-byte, including the shuffle', () => {
    const { runs: runsA } = buildMonteCarloRuns(paramSpecs, model, {}, 12, 55, { sampling: 'lhs' });
    const { runs: runsB } = buildMonteCarloRuns(paramSpecs, model, {}, 12, 55, { sampling: 'lhs' });
    expect(runsA.map(r => r.modelJson.constants[0].value)).toEqual(runsB.map(r => r.modelJson.constants[0].value));
  });

  test('different seeds produce different LHS shuffles (not the same strata order every time)', () => {
    const { runs: runsA } = buildMonteCarloRuns(paramSpecs, model, {}, 12, 1, { sampling: 'lhs' });
    const { runs: runsB } = buildMonteCarloRuns(paramSpecs, model, {}, 12, 2, { sampling: 'lhs' });
    expect(runsA.map(r => r.modelJson.constants[0].value)).not.toEqual(runsB.map(r => r.modelJson.constants[0].value));
  });

  test('LHS on a normal distribution deterministically reaches into both tails at every seed', () => {
    // LHS's stratified [0,1) construction guarantees a draw with
    // u in [0, 1/nRuns) and another with u in [1 - 1/nRuns, 1) on EVERY
    // seed (only the exact position within each stratum, and which run
    // gets which stratum, are randomised) — independent sampling has no
    // such guarantee at small N. At nRuns=10 that's a draw beyond
    // standardNormalQuantile(0.1) ≈ ±1.2816 on both sides, always.
    const spec = [{ id: 'a', name: 'A', distribution: { kind: 'normal', mean: 0, stddev: 1 } }];
    const m = { constants: [{ id: 'a', name: 'A', value: 0 }], stocks: [] };
    for (const seed of [1, 2, 42, 999]) {
      const { draws } = buildMonteCarloRuns(spec, m, {}, 10, seed, { sampling: 'lhs' });
      const vals = draws.map(d => d.a);
      expect(Math.min(...vals)).toBeLessThan(-1.2);
      expect(Math.max(...vals)).toBeGreaterThan(1.2);
    }
  });
});

describe('computePercentileBands', () => {
  const timeAxis = [0, 1, 2];

  test('computes p5/p25/p50/p75/p95 per timestep, linear interpolation (R-7)', () => {
    // 5 runs with values 1..5 at every timestep — a known-exact case for R-7.
    const runResults = [1, 2, 3, 4, 5].map(v => ({
      label: `r${v}`,
      result: { timeAxis, timeSeries: { out: [v, v, v] } },
    }));
    const bands = computePercentileBands(runResults, 'out', timeAxis);
    expect(bands).toHaveLength(3);
    expect(bands[0]).toEqual({ time: 0, p5: 1.2, p25: 2, p50: 3, p75: 4, p95: 4.8 });
  });

  test('excludes failed runs from the bands', () => {
    const runResults = [
      { label: 'ok1', result: { timeAxis, timeSeries: { out: [1, 1, 1] } } },
      { label: 'ok2', result: { timeAxis, timeSeries: { out: [3, 3, 3] } } },
      { label: 'failed', error: 'validation error' },
    ];
    const bands = computePercentileBands(runResults, 'out', timeAxis);
    expect(bands[0].p50).toBeCloseTo(2, 5);
  });

  test('returns an empty array when every run failed', () => {
    expect(computePercentileBands([{ label: 'x', error: 'nope' }], 'out', timeAxis)).toEqual([]);
  });

  test('returns an empty array when timeAxis is missing', () => {
    const runResults = [{ label: 'ok', result: { timeAxis, timeSeries: { out: [1, 2, 3] } } }];
    expect(computePercentileBands(runResults, 'out', null)).toEqual([]);
  });

  test('a NaN/non-finite sample at a timestep is excluded from that timestep only', () => {
    const runResults = [
      { label: 'ok1', result: { timeAxis, timeSeries: { out: [1, NaN, 1] } } },
      { label: 'ok2', result: { timeAxis, timeSeries: { out: [3, 3, 3] } } },
    ];
    const bands = computePercentileBands(runResults, 'out', timeAxis);
    expect(bands[1].p50).toBe(3); // only ok2's value survives at t=1
  });

  test('a timestep with zero surviving values gets null percentiles, not a crash', () => {
    const runResults = [
      { label: 'ok1', result: { timeAxis, timeSeries: { out: [1, NaN, 1] } } },
      { label: 'ok2', result: { timeAxis, timeSeries: { out: [3, NaN, 3] } } },
    ];
    const bands = computePercentileBands(runResults, 'out', timeAxis);
    expect(bands[1].p50).toBeNull();
  });

  test('an element argument picks that composite element out of a subscripted output\'s per-timestep object', () => {
    const runResults = [
      { label: 'ok1', result: { timeAxis, timeSeries: { out: [{ East: 1, West: 10 }, { East: 1, West: 10 }, { East: 1, West: 10 }] } } },
      { label: 'ok2', result: { timeAxis, timeSeries: { out: [{ East: 3, West: 30 }, { East: 3, West: 30 }, { East: 3, West: 30 }] } } },
    ];
    const eastBands = computePercentileBands(runResults, 'out', timeAxis, undefined, 'East');
    expect(eastBands[0].p50).toBe(2);
    const westBands = computePercentileBands(runResults, 'out', timeAxis, undefined, 'West');
    expect(westBands[0].p50).toBe(20);
  });

  test('without an element argument, a subscripted output\'s object values are non-finite and excluded entirely (documents the scalar-only default, not a crash)', () => {
    const runResults = [{ label: 'ok', result: { timeAxis, timeSeries: { out: [{ East: 1 }, { East: 1 }, { East: 1 }] } } }];
    const bands = computePercentileBands(runResults, 'out', timeAxis);
    expect(bands[0].p50).toBeNull();
  });
});
