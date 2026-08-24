import { describe, test, expect } from 'vitest';
import { spearmanCorrelation, rankParameterSensitivity, OUTPUT_STATS } from '../../src/engine/sensitivityRanking.js';
import { buildMonteCarloRuns } from '../../src/engine/monteCarlo.js';
import { runBatch } from '../../src/engine/batchRun.js';

describe('spearmanCorrelation', () => {
  test('a perfectly monotonically increasing relationship is rho=1', () => {
    expect(spearmanCorrelation([1, 2, 3, 4, 5], [10, 20, 30, 40, 50])).toBeCloseTo(1, 6);
  });

  test('a perfectly monotonically decreasing relationship is rho=-1', () => {
    expect(spearmanCorrelation([1, 2, 3, 4, 5], [50, 40, 30, 20, 10])).toBeCloseTo(-1, 6);
  });

  test('a constant y (no variation to correlate against) is rho=0, not NaN', () => {
    expect(spearmanCorrelation([1, 2, 3, 4], [7, 7, 7, 7])).toBe(0);
  });

  test('a constant x is rho=0, not NaN', () => {
    expect(spearmanCorrelation([5, 5, 5, 5], [1, 2, 3, 4])).toBe(0);
  });

  test('tied values are handled via average rank without crashing', () => {
    const rho = spearmanCorrelation([1, 1, 2, 2], [10, 10, 20, 20]);
    expect(rho).toBeCloseTo(1, 6);
  });

  test('fewer than 2 points returns null', () => {
    expect(spearmanCorrelation([1], [1])).toBeNull();
    expect(spearmanCorrelation([], [])).toBeNull();
  });

  test('mismatched lengths returns null rather than throwing', () => {
    expect(spearmanCorrelation([1, 2], [1])).toBeNull();
  });
});

describe('OUTPUT_STATS', () => {
  test('final/peak/mean compute the expected statistic', () => {
    expect(OUTPUT_STATS.final([1, 2, 3])).toBe(3);
    expect(OUTPUT_STATS.peak([1, 5, 2])).toBe(5);
    expect(OUTPUT_STATS.mean([2, 4, 6])).toBe(4);
  });

  test('peak does not crash on a very long series (no Math.max(...vals) spread)', () => {
    const longSeries = Array.from({ length: 200000 }, (_, i) => i % 1000);
    expect(OUTPUT_STATS.peak(longSeries)).toBe(999);
  });
});

function syntheticBatch(paramSpecs, computeOutput, nRuns, seed) {
  const model = { constants: paramSpecs.map(s => ({ id: s.id, name: s.name, value: 1 })), stocks: [] };
  const { runs, draws } = buildMonteCarloRuns(paramSpecs, model, {}, nRuns, seed);
  // Build synthetic runResults directly (no real engine run needed —
  // ranking is a pure post-pass over runBatch's own output shape) so the
  // math can be pinned against a known ground-truth relationship.
  const runResults = draws.map((d, i) => ({
    label: runs[i].label,
    result: { timeSeries: { out: [computeOutput(d)] }, timeAxis: [0] },
  }));
  return { draws, runResults };
}

describe('rankParameterSensitivity — recovers the dominant parameter on a synthetic linear model', () => {
  const paramSpecs = [
    { id: 'dominant', name: 'Dominant', distribution: { kind: 'uniform', min: 0, max: 10 } },
    { id: 'noise', name: 'Noise', distribution: { kind: 'uniform', min: 0, max: 10 } },
  ];

  test('a parameter with a strong positive effect ranks first with positive rho', () => {
    const { draws, runResults } = syntheticBatch(paramSpecs, d => 5 * d.dominant + 0.01 * d.noise, 60, 42);
    const ranking = rankParameterSensitivity(paramSpecs, draws, runResults, 'out', 'final');
    expect(ranking[0].id).toBe('dominant');
    expect(ranking[0].rho).toBeGreaterThan(0.9);
    expect(ranking[0].n).toBe(60);
  });

  test('a parameter with a strong negative effect ranks first with negative rho', () => {
    const { draws, runResults } = syntheticBatch(paramSpecs, d => -5 * d.dominant + 0.01 * d.noise, 60, 42);
    const ranking = rankParameterSensitivity(paramSpecs, draws, runResults, 'out', 'final');
    expect(ranking[0].id).toBe('dominant');
    expect(ranking[0].rho).toBeLessThan(-0.9);
  });

  test('rows are sorted by |rho| descending, not signed rho descending', () => {
    // "noise" here has a real but much weaker NEGATIVE effect than
    // "dominant"'s positive one — |rho| ordering must still put dominant
    // first even though a naive signed sort would put a strong negative
    // rho below a weak positive one.
    const { draws, runResults } = syntheticBatch(paramSpecs, d => 5 * d.dominant - 0.5 * d.noise, 60, 3);
    const ranking = rankParameterSensitivity(paramSpecs, draws, runResults, 'out', 'final');
    expect(Math.abs(ranking[0].rho)).toBeGreaterThanOrEqual(Math.abs(ranking[1].rho));
  });
});

describe('rankParameterSensitivity — honesty and edge cases', () => {
  const paramSpecs = [{ id: 'a', name: 'A', distribution: { kind: 'uniform', min: 0, max: 10 } }];

  test('a failed run (no result) is excluded from n, not a crash', () => {
    const model = { constants: [{ id: 'a', name: 'A', value: 1 }], stocks: [] };
    const { runs, draws } = buildMonteCarloRuns(paramSpecs, model, {}, 5, 42);
    const runResults = draws.map((d, i) => (
      i === 2 ? { label: runs[i].label, error: 'boom' } : { label: runs[i].label, result: { timeSeries: { out: [d.a] }, timeAxis: [0] } }
    ));
    const ranking = rankParameterSensitivity(paramSpecs, draws, runResults, 'out', 'final');
    expect(ranking[0].n).toBe(4);
  });

  test('fewer than 2 surviving runs returns [], not a crash', () => {
    const runResults = [{ label: 'r1', result: { timeSeries: { out: [1] }, timeAxis: [0] } }];
    expect(rankParameterSensitivity(paramSpecs, [{ a: 5 }], runResults, 'out', 'final')).toEqual([]);
  });

  test('an unknown output id (missing from timeSeries) returns [], not a crash', () => {
    const runResults = [
      { label: 'r1', result: { timeSeries: {}, timeAxis: [0] } },
      { label: 'r2', result: { timeSeries: {}, timeAxis: [0] } },
    ];
    expect(rankParameterSensitivity(paramSpecs, [{ a: 1 }, { a: 2 }], runResults, 'missing', 'final')).toEqual([]);
  });

  test('a subscripted output uses the element argument to pick the right series', () => {
    const model = { constants: [{ id: 'a', name: 'A', value: 1 }], stocks: [] };
    const { runs, draws } = buildMonteCarloRuns(paramSpecs, model, {}, 30, 42);
    // North tracks the parameter directly; South is pure noise (independent
    // of the draw) — only the North ranking should show a strong rho.
    const runResults = draws.map((d, i) => ({
      label: runs[i].label,
      result: { timeSeries: { out: [{ North: d.a, South: (i * 37) % 11 }] }, timeAxis: [0] },
    }));
    const northRanking = rankParameterSensitivity(paramSpecs, draws, runResults, 'out', 'final', 'North');
    expect(northRanking[0].rho).toBeCloseTo(1, 6);
  });

  test('end-to-end via a real engine runBatch (not just synthetic results): dominant parameter recovered', () => {
    const specs = [
      { id: 'k', name: 'K', distribution: { kind: 'uniform', min: 1, max: 10 } },
      { id: 'j', name: 'J', distribution: { kind: 'uniform', min: 1, max: 10 } },
    ];
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'y', name: 'y', units: '', equation: 'k * 3 + j * 0.01' }],
      constants: [{ id: 'k', name: 'k', units: '', value: 5 }, { id: 'j', name: 'j', units: '', value: 5 }],
      tableFunctions: [], causalLinks: [], goals: [], evidence: [], backingLinks: [], referenceModes: [],
      subscriptRanges: [],
      experimentDefaults: {},
    };
    const config = { stopTime: 1, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['y'] };
    const { runs, draws } = buildMonteCarloRuns(specs, model, config, 50, 7);
    const runResults = runBatch(runs);
    const ranking = rankParameterSensitivity(specs, draws, runResults, 'y', 'final');
    expect(ranking[0].id).toBe('k');
    expect(ranking[0].rho).toBeGreaterThan(0.9);
  });
});
