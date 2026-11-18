// mulberry32 PRNG and stochastic samplers.
// ZERO uses of Math.random() in this file — enforced by grep in CI.

/**
 * createPrng(seed) → () => number in [0,1)
 * Implements mulberry32 exactly as specified in CLAUDE.md.
 */
export function createPrng(seed) {
  let s = seed | 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * sampleNormal(mean, sd, rng) → number
 * Box-Muller transform. Never returns NaN.
 */
export function sampleNormal(mean, sd, rng) {
  if (sd <= 0) return mean;
  let u1;
  do { u1 = rng(); } while (u1 === 0);
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + sd * z;
}

/**
 * sampleUniform(min, max, rng) → number
 */
export function sampleUniform(min, max, rng) {
  if (min >= max) throw new Error(`sampleUniform: min (${min}) must be less than max (${max})`);
  return uniformQuantile(min, max, rng());
}

// ── 4F (FN-13, remaining half) — inverse-CDF quantile functions ───────────────
// Latin Hypercube Sampling needs each distribution's inverse CDF as a
// function of an externally-supplied u in [0,1) (one per stratum), not a
// function that draws its own rng() call — the strata themselves, not the
// distribution shape, are what get stratified. sampleUniform/sampleTriangular
// above are rewritten in terms of these so there's one source of truth for
// each shape's inverse-CDF formula, drawn via the shared rng in the ordinary
// (non-LHS) sampling path and driven directly by a stratum's u in the LHS one.

/**
 * uniformQuantile(min, max, u) → number, u in [0,1).
 */
export function uniformQuantile(min, max, u) {
  if (min >= max) throw new Error(`uniformQuantile: min (${min}) must be less than max (${max})`);
  return min + u * (max - min);
}

// ── 3E (FN-13, distributions half) — the modellers'-favourite samplers ────────
// Degenerate parameters degrade gracefully (return the distribution's
// central value) rather than throwing, mirroring sampleNormal's sd <= 0
// behaviour — a judgmental range collapsed to a point is a point, not an
// error.

/**
 * triangularQuantile(min, mode, max, u) → number, u in [0,1).
 */
export function triangularQuantile(min, mode, max, u) {
  if (!(min < max)) return mode ?? min;
  const m = Math.min(Math.max(mode, min), max);
  const fc = (m - min) / (max - min);
  if (u < fc) return min + Math.sqrt(u * (max - min) * (m - min));
  return max - Math.sqrt((1 - u) * (max - min) * (max - m));
}

/**
 * sampleTriangular(min, mode, max, rng) → number — inverse-CDF sampling.
 */
export function sampleTriangular(min, mode, max, rng) {
  return triangularQuantile(min, mode, max, rng());
}

/**
 * sampleExponential(mean, rng) → number — inverse-CDF; mean is the
 * distribution mean (1/rate), the parameterisation modellers reason in.
 */
export function sampleExponential(mean, rng) {
  if (mean <= 0) return 0;
  let u;
  do { u = rng(); } while (u === 1); // log(0) guard
  return -mean * Math.log(1 - u);
}

/**
 * samplePoisson(mean, rng) → integer ≥ 0. Knuth's product method for small
 * means; a rounded, clamped normal approximation for mean ≥ 30, where
 * Knuth's loop cost grows linearly with the mean and the approximation
 * error is far below sampling noise.
 */
export function samplePoisson(mean, rng) {
  if (mean <= 0) return 0;
  if (mean >= 30) return Math.max(0, Math.round(sampleNormal(mean, Math.sqrt(mean), rng)));
  const limit = Math.exp(-mean);
  let k = 0;
  let p = 1;
  do { k++; p *= rng(); } while (p > limit);
  return k - 1;
}

/**
 * sampleLognormal(mu, sigma, rng) → number — exp of a normal draw; mu and
 * sigma are the LOG-space mean and standard deviation (the standard
 * parameterisation; the median is e^mu).
 */
export function sampleLognormal(mu, sigma, rng) {
  if (sigma <= 0) return Math.exp(mu);
  return Math.exp(sampleNormal(mu, sigma, rng));
}

// ── 4F (FN-13, remaining half) — normal quantile (inverse CDF) ────────────────
// sampleNormal above draws via Box-Muller, which consumes rng() directly and
// has no notion of "the value at cumulative probability p" — LHS needs
// exactly that (one normal-distributed value per stratum's u), so a real
// quantile function is required, not a reparametrisation of Box-Muller.
//
// Peter Acklam's rational (Chebyshev-like) approximation to the standard
// normal inverse CDF — small, well-known (the standard reference
// implementation cited across statistics libraries), and accurate to about
// 1.15e-9 relative error over the whole (0,1) domain, far tighter than
// anything LHS's stratum placement needs.
const ACKLAM_A = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
const ACKLAM_B = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
const ACKLAM_C = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
const ACKLAM_D = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
const ACKLAM_P_LOW = 0.02425;

/**
 * standardNormalQuantile(p) → z, the standard-normal (mean 0, sd 1) value at
 * cumulative probability p, p in (0,1). p<=0/p>=1 return -Infinity/Infinity
 * (the true limits, never NaN) rather than throwing — LHS's own stratum
 * construction never produces an exact 0 or 1, but a caller passing one
 * directly shouldn't get a silent NaN.
 */
export function standardNormalQuantile(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const pHigh = 1 - ACKLAM_P_LOW;
  if (p < ACKLAM_P_LOW) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((ACKLAM_C[0] * q + ACKLAM_C[1]) * q + ACKLAM_C[2]) * q + ACKLAM_C[3]) * q + ACKLAM_C[4]) * q + ACKLAM_C[5])
      / ((((ACKLAM_D[0] * q + ACKLAM_D[1]) * q + ACKLAM_D[2]) * q + ACKLAM_D[3]) * q + 1);
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (((((ACKLAM_A[0] * r + ACKLAM_A[1]) * r + ACKLAM_A[2]) * r + ACKLAM_A[3]) * r + ACKLAM_A[4]) * r + ACKLAM_A[5]) * q
      / (((((ACKLAM_B[0] * r + ACKLAM_B[1]) * r + ACKLAM_B[2]) * r + ACKLAM_B[3]) * r + ACKLAM_B[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((ACKLAM_C[0] * q + ACKLAM_C[1]) * q + ACKLAM_C[2]) * q + ACKLAM_C[3]) * q + ACKLAM_C[4]) * q + ACKLAM_C[5])
    / ((((ACKLAM_D[0] * q + ACKLAM_D[1]) * q + ACKLAM_D[2]) * q + ACKLAM_D[3]) * q + 1);
}

/**
 * normalQuantile(mean, sd, u) → number, u in [0,1). Degenerate sd<=0
 * collapses to the mean, same convention sampleNormal/sampleLognormal use.
 */
export function normalQuantile(mean, sd, u) {
  if (sd <= 0) return mean;
  return mean + sd * standardNormalQuantile(u);
}

/**
 * lognormalQuantile(mu, sigma, u) → number, u in [0,1) — exp of a normal
 * quantile; mu/sigma are the log-space parameters, same as sampleLognormal.
 */
export function lognormalQuantile(mu, sigma, u) {
  if (sigma <= 0) return Math.exp(mu);
  return Math.exp(normalQuantile(mu, sigma, u));
}

// ── Pink (correlated) noise — ADR-049 ─────────────────────────────────────────
// White noise passed through a first-order exponential smooth: Sterman's
// "pink noise" (Business Dynamics, 2000, Appendix B), the standard way SD
// models represent random variation that persists for a while rather than
// jumping independently every DT. Sterman's structure scales the white noise
// by sqrt(24 * tau / DT) so the smoothed output has the requested standard
// deviation whatever DT is; the step below uses the exact discretisation of
// the same process (an Ornstein-Uhlenbeck process sampled every DT), so the
// standard deviation is exactly sd and the autocorrelation at lag L is
// exactly exp(-L / tau), for every DT, rather than approximately so as
// DT/tau → 0. `steps` lets a caller skip ahead several DTs in one draw (a
// call site that went unevaluated for a while, e.g. inside an IF branch)
// without changing the statistics.

/**
 * pinkNoiseStep(prev, mean, sd, tau, dt, rng, steps = 1) → next value.
 * prev is the previous output (start the process at `mean`). tau <= 0 or
 * a non-finite tau degrades to white noise N(mean, sd); sd <= 0 returns
 * mean.
 */
export function pinkNoiseStep(prev, mean, sd, tau, dt, rng, steps = 1) {
  if (!(sd > 0)) return mean;
  if (!(tau > 0) || !Number.isFinite(tau)) return sampleNormal(mean, sd, rng);
  const a = Math.exp(-(steps * dt) / tau);
  const z = sampleNormal(0, 1, rng);
  return mean + a * (prev - mean) + sd * Math.sqrt(1 - a * a) * z;
}

// ── Per-run noise seeds for Monte Carlo — ADR-049 ─────────────────────────────
// Each Monte Carlo run needs its own noise stream (Vensim varies NOISE SEED
// per simulation; Stella reseeds unseeded random functions each run), but
// the whole batch must still be reproducible from the one batch seed. Run i's
// seed is a fixed function of (batchSeed, i): a 32-bit integer hash
// (the murmur3 finaliser) of the pair, so neighbouring runs get unrelated
// streams and the parameter draws, which use createPrng(batchSeed) itself,
// are not disturbed.

/**
 * runNoiseSeed(batchSeed, runIndex) → 32-bit signed integer seed.
 */
export function runNoiseSeed(batchSeed, runIndex) {
  let h = (batchSeed | 0) ^ Math.imul((runIndex + 1) | 0, 0x9E3779B1);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85EBCA6B);
  h ^= h >>> 13;
  h = Math.imul(h, 0xC2B2AE35);
  h ^= h >>> 16;
  return h | 0;
}
