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
