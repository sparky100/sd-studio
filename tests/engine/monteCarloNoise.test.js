import { describe, test, expect } from 'vitest';
import { buildMonteCarloRuns, computePercentileBands } from '../../src/engine/monteCarlo.js';
import { runNoiseSeed } from '../../src/engine/distributions.js';
import { runBatch } from '../../src/engine/batchRun.js';

// Per-run noise seeds in Monte Carlo (ADR-049).

const model = {
  name: 'noisy', stocks: [{ id: 's', name: 'S', initialEquation: '100' }],
  flows: [{ id: 'f', name: 'f', equation: 'g * NORMAL(1, 0.5)', sourceStockId: null, destStockId: 's', biflow: true }],
  constants: [{ id: 'g', name: 'g', value: 1 }],
  auxiliaries: [], tableFunctions: [],
  experimentDefaults: { stopTime: 20, dt: 1, integrationMethod: 'euler', stochasticTerms: true, seed: 5 },
};
const specs = [{ id: 'g', name: 'g', distribution: { kind: 'uniform', min: 0.99, max: 1.01 } }];
const config = { stopTime: 20, dt: 1, integrationMethod: 'euler', stochasticTerms: true, seed: 5 };

describe('runNoiseSeed', () => {
  test('is deterministic, differs between runs and between batch seeds', () => {
    expect(runNoiseSeed(42, 3)).toBe(runNoiseSeed(42, 3));
    const seeds = new Set(Array.from({ length: 1000 }, (_, i) => runNoiseSeed(42, i)));
    expect(seeds.size).toBe(1000);
    expect(runNoiseSeed(42, 0)).not.toBe(runNoiseSeed(43, 0));
    expect(Number.isInteger(runNoiseSeed(42, 0))).toBe(true);
  });
});

describe("buildMonteCarloRuns noise: 'per-run'", () => {
  test('gives every run its own seed, reproducibly from the batch seed', () => {
    const a = buildMonteCarloRuns(specs, model, config, 10, 7, { noise: 'per-run' });
    const b = buildMonteCarloRuns(specs, model, config, 10, 7, { noise: 'per-run' });
    expect(a.noiseSeeds).toEqual(b.noiseSeeds);
    expect(new Set(a.noiseSeeds).size).toBe(10);
    expect(a.runs.map(r => r.config.seed)).toEqual(a.noiseSeeds);
    expect(a.noiseSeeds[0]).toBe(runNoiseSeed(7, 0));
  });

  test('does not change the parameter draws', () => {
    const same = buildMonteCarloRuns(specs, model, config, 10, 7);
    const perRun = buildMonteCarloRuns(specs, model, config, 10, 7, { noise: 'per-run' });
    expect(perRun.draws).toEqual(same.draws);
  });

  test('noise in equations widens the bands; with the same noise it barely does', () => {
    const width = (noise) => {
      const { runs } = buildMonteCarloRuns(specs, model, config, 60, 7, { noise });
      const results = runBatch(runs);
      expect(results.every(r => r.result)).toBe(true);
      const bands = computePercentileBands(results, 's', results[0].result.timeAxis);
      const last = bands.at(-1);
      return last.p95 - last.p5;
    };
    const same = width('same');
    const perRun = width('per-run');
    // 20 steps of N(1, 0.5) noise: end-value sd about 0.5 * sqrt(20) ≈ 2.2,
    // so a 90% band about 7 wide; the parameter alone moves it by under 0.5.
    expect(same).toBeLessThan(0.5);
    expect(perRun).toBeGreaterThan(4);
  });
});

describe("buildMonteCarloRuns noise: 'same' (default)", () => {
  test('leaves every run on the config seed, as before', () => {
    const { runs, noiseSeeds } = buildMonteCarloRuns(specs, model, config, 5, 7);
    expect(runs.every(r => r.config === config)).toBe(true);
    expect(noiseSeeds).toEqual([5, 5, 5, 5, 5]);
  });

  test('reports null seeds when the config leaves the seed to the model', () => {
    const { noiseSeeds } = buildMonteCarloRuns(specs, model, {}, 3, 7);
    expect(noiseSeeds).toEqual([null, null, null]);
  });
});
