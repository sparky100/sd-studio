import { describe, test, expect } from 'vitest';
import {
  createPrng, sampleTriangular, sampleExponential, samplePoisson, sampleLognormal, sampleNormal,
} from '../../src/engine/distributions.js';

// Statistical tests for every in-equation sampler (ADR-049). NORMAL and
// UNIFORM are moment-tested in distributions.test.js; this file covers the
// rest, each against its known mean and variance and, for the continuous
// ones, a Kolmogorov-Smirnov test against the exact CDF. Every draw comes
// from a fixed seed, so a pass is deterministic, not a 1-in-100 coin toss.
// Thresholds: moments within 4 standard errors; KS statistic below the 1%
// critical value 1.63 / sqrt(n).

const N = 20000;
const KS_CRIT = 1.63 / Math.sqrt(N);

function draw(fn, seed) {
  const rng = createPrng(seed);
  return Array.from({ length: N }, () => fn(rng));
}
function moments(xs) {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1);
  return { mean, variance };
}
// Mean within 4 standard errors of the true mean; variance within 4
// standard errors of the true variance, using the sample's own fourth
// central moment for the variance's standard error.
function expectMoments(xs, trueMean, trueVar) {
  const { mean, variance } = moments(xs);
  const n = xs.length;
  expect(Math.abs(mean - trueMean)).toBeLessThan(4 * Math.sqrt(trueVar / n));
  const m4 = xs.reduce((a, b) => a + (b - mean) ** 4, 0) / n;
  const seVar = Math.sqrt(Math.max(m4 - variance * variance, 1e-12) / n);
  expect(Math.abs(variance - trueVar)).toBeLessThan(4 * seVar);
}
function ksStatistic(xs, cdf) {
  const sorted = [...xs].sort((a, b) => a - b);
  const n = sorted.length;
  let d = 0;
  for (let i = 0; i < n; i++) {
    const f = cdf(sorted[i]);
    d = Math.max(d, f - i / n, (i + 1) / n - f);
  }
  return d;
}
// Abramowitz & Stegun 7.1.26 erf, accurate to 1.5e-7 — ample for a KS test.
function erf(x) {
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const normalCdf = (x, m, s) => 0.5 * (1 + erf((x - m) / (s * Math.SQRT2)));

describe('TRIANGULAR(min, mode, max)', () => {
  const [a, c, b] = [5, 8, 15];
  const cdf = x => (x <= a ? 0 : x >= b ? 1 : x <= c ? (x - a) ** 2 / ((b - a) * (c - a)) : 1 - (b - x) ** 2 / ((b - a) * (b - c)));
  const xs = draw(rng => sampleTriangular(a, c, b, rng), 11);

  test('mean (a+c+b)/3 and variance (a²+b²+c²−ab−ac−bc)/18', () => {
    expectMoments(xs, (a + b + c) / 3, (a * a + b * b + c * c - a * b - a * c - b * c) / 18);
  });
  test('matches the triangular CDF (Kolmogorov-Smirnov)', () => {
    expect(ksStatistic(xs, cdf)).toBeLessThan(KS_CRIT);
  });
  test('stays within [min, max]', () => {
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(a);
    expect(Math.max(...xs)).toBeLessThanOrEqual(b);
  });
  test('a mode at either end still matches its CDF', () => {
    const left = draw(rng => sampleTriangular(0, 0, 1, rng), 12);
    expect(ksStatistic(left, x => 1 - (1 - x) ** 2)).toBeLessThan(KS_CRIT);
    const right = draw(rng => sampleTriangular(0, 1, 1, rng), 13);
    expect(ksStatistic(right, x => x * x)).toBeLessThan(KS_CRIT);
  });
  test('degenerate range returns the mode', () => {
    expect(sampleTriangular(3, 3, 3, createPrng(1))).toBe(3);
  });
});

describe('EXPONENTIAL(mean)', () => {
  const mean = 4;
  const xs = draw(rng => sampleExponential(mean, rng), 21);

  test('mean and variance mean²', () => {
    expectMoments(xs, mean, mean * mean);
  });
  test('matches the exponential CDF (Kolmogorov-Smirnov)', () => {
    expect(ksStatistic(xs, x => 1 - Math.exp(-x / mean))).toBeLessThan(KS_CRIT);
  });
  test('never negative; mean <= 0 returns 0', () => {
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(sampleExponential(0, createPrng(1))).toBe(0);
  });
});

describe('POISSON(mean)', () => {
  function pmf(k, lambda) {
    let p = Math.exp(-lambda);
    for (let i = 1; i <= k; i++) p *= lambda / i;
    return p;
  }

  test('small mean (Knuth method): mean and variance both lambda', () => {
    expectMoments(draw(rng => samplePoisson(3, rng), 31), 3, 3);
  });
  test('small mean: every count 0..10 occurs at its Poisson frequency', () => {
    const xs = draw(rng => samplePoisson(3, rng), 32);
    for (let k = 0; k <= 10; k++) {
      const p = pmf(k, 3);
      const freq = xs.filter(x => x === k).length / N;
      expect(Math.abs(freq - p)).toBeLessThan(4 * Math.sqrt(p * (1 - p) / N) + 1e-4);
    }
  });
  test('large mean (normal approximation, mean >= 30): mean and variance both lambda', () => {
    expectMoments(draw(rng => samplePoisson(50, rng), 33), 50, 50);
  });
  test('draws are non-negative integers; mean <= 0 returns 0', () => {
    const xs = draw(rng => samplePoisson(0.5, rng), 34);
    expect(xs.every(x => Number.isInteger(x) && x >= 0)).toBe(true);
    expect(samplePoisson(0, createPrng(1))).toBe(0);
  });
});

describe('LOGNORMAL(mu, sigma)', () => {
  const [mu, sigma] = [0.5, 0.4];
  const xs = draw(rng => sampleLognormal(mu, sigma, rng), 41);

  test('mean e^(mu+σ²/2) and variance (e^σ² − 1)e^(2mu+σ²)', () => {
    expectMoments(xs, Math.exp(mu + sigma * sigma / 2), (Math.exp(sigma * sigma) - 1) * Math.exp(2 * mu + sigma * sigma));
  });
  test('matches the lognormal CDF (Kolmogorov-Smirnov)', () => {
    expect(ksStatistic(xs, x => normalCdf(Math.log(x), mu, sigma))).toBeLessThan(KS_CRIT);
  });
  test('always positive; sigma <= 0 returns the median e^mu', () => {
    expect(Math.min(...xs)).toBeGreaterThan(0);
    expect(sampleLognormal(mu, 0, createPrng(1))).toBe(Math.exp(mu));
  });
});

describe('NORMAL(mean, sd) shape', () => {
  test('matches the normal CDF (Kolmogorov-Smirnov), not just its first two moments', () => {
    const xs = draw(rng => sampleNormal(100, 15, rng), 51);
    expect(ksStatistic(xs, x => normalCdf(x, 100, 15))).toBeLessThan(KS_CRIT);
  });
});
