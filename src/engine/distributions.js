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
  return min + rng() * (max - min);
}

// ── 3E (FN-13, distributions half) — the modellers'-favourite samplers ────────
// Degenerate parameters degrade gracefully (return the distribution's
// central value) rather than throwing, mirroring sampleNormal's sd <= 0
// behaviour — a judgmental range collapsed to a point is a point, not an
// error.

/**
 * sampleTriangular(min, mode, max, rng) → number — inverse-CDF sampling.
 */
export function sampleTriangular(min, mode, max, rng) {
  if (!(min < max)) return mode ?? min;
  const m = Math.min(Math.max(mode, min), max);
  const u = rng();
  const fc = (m - min) / (max - min);
  if (u < fc) return min + Math.sqrt(u * (max - min) * (m - min));
  return max - Math.sqrt((1 - u) * (max - min) * (max - m));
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
