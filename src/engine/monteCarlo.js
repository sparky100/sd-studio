// Pure Monte Carlo / stochastic sensitivity helpers — no React/DOM, mirrors
// SensitivityPanel.jsx's existing linspace/build2DRuns deterministic-sweep
// helpers, but draws each run's parameter values from a distribution instead
// of a fixed grid. Reuses distributions.js's sampleNormal/sampleUniform
// directly (NOT equations.js's private inlined copies of the same math —
// those exist purely to dodge a circular import from inside the equation
// evaluator; no such concern calling distributions.js from here).

import { createPrng, runNoiseSeed, sampleNormal, sampleUniform, sampleTriangular, sampleLognormal, uniformQuantile, triangularQuantile, normalQuantile, lognormalQuantile } from './distributions.js';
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

// 4F (FN-13, remaining half): the inverse-CDF counterpart to
// sampleParameterValue above — maps an externally-supplied u in [0,1)
// (one LHS stratum) through the chosen distribution's quantile function,
// rather than drawing its own rng() call.
export function sampleParameterQuantile(distribution, u) {
  if (distribution.kind === 'normal') return normalQuantile(distribution.mean, distribution.stddev, u);
  if (distribution.kind === 'uniform') return uniformQuantile(distribution.min, distribution.max, u);
  if (distribution.kind === 'triangular') return triangularQuantile(distribution.min, distribution.mode, distribution.max, u);
  if (distribution.kind === 'lognormal') return lognormalQuantile(distribution.mu, distribution.sigma, u);
  throw new Error(`Unknown distribution kind '${distribution.kind}'`);
}

// Fisher-Yates, driven by the SAME shared PRNG buildMonteCarloRuns advances
// sequentially for every draw — preserves the "same seed reproduces the
// exact same run list byte-for-byte" guarantee for the LHS path too.
function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }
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
// linspace, just extended to the sampled case (and, below, to LHS too).
//
// options.sampling: 'independent' (default) | 'lhs'. Latin Hypercube
// Sampling partitions each parameter's [0,1) into nRuns strata, draws one
// uniform within each stratum, independently shuffles that parameter's
// stratum order, then maps every value through the distribution's own
// quantile function — better coverage than independent sampling at equal N
// (every stratum of every parameter's marginal is guaranteed to be hit
// exactly once, rather than left to chance), at the cost of needing a real
// inverse-CDF per distribution kind (see distributions.js). Independent
// sampling stays the default: LHS is offered as an explicit, labelled
// choice rather than silently changing existing callers' behaviour.
//
// options.noise: 'same' (default) | 'per-run' (ADR-049). With 'same', every
// run uses config.seed, so in-equation noise (NORMAL(), PINK_NOISE(), ...) is
// the identical stream in every run and only the sampled parameters spread
// the bands — common random numbers, right for isolating parameter effects.
// With 'per-run', run i uses runNoiseSeed(seed, i) instead, so the noise
// differs between runs and its spread shows in the bands too (Vensim's
// varying NOISE SEED; Stella's reseeding each run). Both are reproducible
// from the batch seed. Only matters when config.stochasticTerms is on.
//
// Returns { runs, draws, noiseSeeds }: noiseSeeds[i] is the seed run i's
// noise used (under 'same', config.seed, or null when the config leaves
// the seed to the model's own experiment settings).
// `runs`/`draws`: `runs` is runBatch-ready, `draws[i]` is
// `{ [paramId]: value }` for runs[i] — returned structurally (not just
// baked into the label string) so sensitivityRanking.js can correlate each
// parameter's actual drawn value against the run's output without
// re-parsing it back out of display text.
export function buildMonteCarloRuns(paramSpecs, model, config, nRuns, seed, options = {}) {
  const sampling = options.sampling === 'lhs' ? 'lhs' : 'independent';
  const perRunNoise = options.noise === 'per-run';
  const rng = createPrng(seed);
  const runs = [];
  const draws = [];
  const noiseSeeds = [];

  // perParamValues[p][i] = parameter p's value for run i, precomputed for
  // every parameter before any run is assembled (LHS's stratification is a
  // property of the whole draw sequence for a parameter, not of one run).
  let perParamValues = null;
  if (sampling === 'lhs') {
    perParamValues = paramSpecs.map(spec => {
      const strataU = [];
      for (let i = 0; i < nRuns; i++) strataU.push((i + rng()) / nRuns);
      shuffleInPlace(strataU, rng);
      return strataU.map(u => sampleParameterQuantile(spec.distribution, u));
    });
  }

  for (let i = 0; i < nRuns; i++) {
    const overrides = {};
    const labelParts = [];
    const drawn = {};
    for (let p = 0; p < paramSpecs.length; p++) {
      const spec = paramSpecs[p];
      const value = sampling === 'lhs' ? perParamValues[p][i] : sampleParameterValue(spec.distribution, rng);
      overrides[spec.id] = value;
      drawn[spec.id] = value;
      labelParts.push(`${spec.name}=${Math.round(value * 1000) / 1000}`);
    }
    draws.push(drawn);
    const noiseSeed = perRunNoise ? runNoiseSeed(seed, i) : (config?.seed ?? null);
    noiseSeeds.push(noiseSeed);
    runs.push({
      label: `Run ${i + 1} (${labelParts.join(', ')})`,
      modelJson: applyOverrides(model, overrides).model,
      config: perRunNoise ? { ...config, seed: noiseSeed } : config,
    });
  }
  return { runs, draws, noiseSeeds };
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
