// mulberry32 PRNG — no Math.random()
// Sprint S1

export function createPrng(seed) {
  seed = seed | 0;
  return function() {
    seed = seed + 0x6D2B79F5 | 0;
    var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function sampleNormal(mean, sd, rng) {
  if (sd <= 0) return mean;
  const u1 = rng();
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + sd * z;
}

export function sampleUniform(min, max, rng) {
  if (min >= max) {
    throw new Error(`UNIFORM: min (${min}) must be less than max (${max})`);
  }
  return min + rng() * (max - min);
}
