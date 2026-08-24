// Pure Monte Carlo / stochastic sensitivity helpers — no React/DOM, mirrors
// SensitivityPanel.jsx's existing linspace/build2DRuns deterministic-sweep
// helpers, but draws each run's parameter values from a distribution instead
// of a fixed grid. Reuses distributions.js's sampleNormal/sampleUniform
// directly (NOT equations.js's private inlined copies of the same math —
// those exist purely to dodge a circular import from inside the equation
// evaluator; no such concern calling distributions.js from here).

import { createPrng, sampleNormal, sampleUniform, sampleTriangular, sampleLognormal } from './distributions.js';
import { applyOverrides } from './applyOverrides.js';

// distribution: { kind: 'uniform', min, max } | { kind: 'normal', mean, stddev }
//   | { kind: 'triangular', min, mode, max } | { kind: 'lognormal', mu, sigma }
// (3E/FN-13: triangular and lognormal — the judgmental-range favourites;
// mu/sigma are log-space parameters, median e^mu.)
export function sampleParameterValue(distribution, rng) {
  if (distribution.kind === 'normal') return sampleNormal(distribution.mean, distribution.stddev, rng);
  if (distribution.kind === 'uniform') return sampleUniform(distribution.min, distribution.max, rng);
  if (distribution.kind === 'triangular') return sampleTriangular(distribution.min, distribution.mode, distribution.max, rng);
  if (distribution.kind === 'lognormal') return sampleLognormal(distribution.mu, distribution.sigma, rng);
  throw new Error(`Unknown distribution kind '${distribution.kind}'`);
}

// paramSpecs: [{ id, name, distribution }] — every run draws EVERY listed
// parameter independently from its own distribution (joint/multi-parameter
// sampling — the standard meaning of "Monte Carlo uncertainty analysis" in
// Vensim/Stella), not one parameter varied at a time the way the
// deterministic sweeps above do.
//
// One shared PRNG, advanced sequentially across every parameter of every
// run (param 0's draw, param 1's draw, ..., then run 2's draws, ...) so the
// same seed always reproduces the exact same run list byte-for-byte — the
// same reproducibility guarantee the deterministic sweeps already have via
// linspace, just extended to the sampled case.
export function buildMonteCarloRuns(paramSpecs, model, config, nRuns, seed) {
  const rng = createPrng(seed);
  const runs = [];
  for (let i = 0; i < nRuns; i++) {
    const overrides = {};
    const labelParts = [];
    for (const spec of paramSpecs) {
      const value = sampleParameterValue(spec.distribution, rng);
      overrides[spec.id] = value;
      labelParts.push(`${spec.name}=${Math.round(value * 1000) / 1000}`);
    }
    runs.push({
      label: `Run ${i + 1} (${labelParts.join(', ')})`,
      modelJson: applyOverrides(model, overrides).model,
      config,
    });
  }
  return runs;
}

// runResults: [{ label, result, error }] from useBatchSimulation. Percentile
// bands per timestep for one output variable — a failed run (a sample that
// landed in, say, a divide-by-zero region of parameter space — expected and
// fine; that's the point of sampling widely) is silently excluded from the
// bands rather than failing the whole computation, same "ignore failures,
// don't let one poison the rest" spirit as gridValueRange's Number.isFinite
// filter for the deterministic 2D heatmap.
// percentiles: number[] in [0,100], e.g. [5, 25, 50, 75, 95].
// element: optional composite-element key (see subscriptUtils.js) — when
// outputId names a subscripted variable, each timestep's raw value is a
// { [compositeKey]: number } map, not a number, so the ONE element the
// caller wants a band for must be picked out before computing percentiles.
// Omit (or pass null/undefined) for a scalar output, where the raw value is
// already the number itself.
export function computePercentileBands(runResults, outputId, timeAxis, percentiles = [5, 25, 50, 75, 95], element = null) {
  const ok = (runResults || []).filter(r => r.result);
  if (ok.length === 0 || !timeAxis) return [];
  return timeAxis.map((time, i) => {
    const vals = ok
      .map(r => {
        const raw = r.result.timeSeries[outputId]?.[i];
        return element ? raw?.[element] : raw;
      })
      .filter(v => Number.isFinite(v))
      .sort((a, b) => a - b);
    const row = { time };
    for (const p of percentiles) row[`p${p}`] = percentileOf(vals, p);
    return row;
  });
}

// Linear-interpolation percentile (Excel's PERCENTILE.INC / "R-7" method) —
// a standard, unsurprising choice; the exact percentile method barely
// matters at typical Monte Carlo sample sizes (tens to a few hundred runs,
// see MAX_RUNS_MC in SensitivityPanel.jsx).
function percentileOf(sortedVals, p) {
  if (sortedVals.length === 0) return null;
  if (sortedVals.length === 1) return sortedVals[0];
  const rank = (p / 100) * (sortedVals.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sortedVals[lo];
  const frac = rank - lo;
  return sortedVals[lo] + frac * (sortedVals[hi] - sortedVals[lo]);
}
