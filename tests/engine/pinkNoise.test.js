import { describe, test, expect } from 'vitest';
import { createPrng, pinkNoiseStep } from '../../src/engine/distributions.js';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { translateXmileEquation } from '../../src/engine/xmileDialect.js';
import { modelJsonToXmileWithReport } from '../../src/engine/xmile.js';

// PINK_NOISE(mean, sd, correlationTime) — ADR-049.

function model(equation, ed = {}) {
  return {
    name: 'pink', stocks: [], flows: [], constants: [], tableFunctions: [],
    auxiliaries: [{ id: 'p', name: 'p', equation }],
    experimentDefaults: { stopTime: 20000, dt: 1, stochasticTerms: true, seed: 3, integrationMethod: 'rk4', ...ed },
  };
}
function stats(series, lagSteps) {
  const n = series.length;
  const mean = series.reduce((a, b) => a + b, 0) / n;
  const variance = series.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  let c = 0;
  for (let i = 0; i + lagSteps < n; i++) c += (series[i] - mean) * (series[i + lagSteps] - mean);
  return { mean, sd: Math.sqrt(variance), autocorr: c / ((n - lagSteps) * variance) };
}

describe('PINK_NOISE in a run', () => {
  test('has the requested mean and standard deviation, and autocorrelation e^-1 at one correlation time', () => {
    const r = buildModel(model('PINK_NOISE(10, 2, 5)'), {}).run();
    const s = stats(r.timeSeries.p, 5);
    expect(s.mean).toBeGreaterThan(9.8);
    expect(s.mean).toBeLessThan(10.2);
    expect(s.sd).toBeGreaterThan(1.9);
    expect(s.sd).toBeLessThan(2.1);
    expect(s.autocorr).toBeGreaterThan(Math.exp(-1) - 0.05);
    expect(s.autocorr).toBeLessThan(Math.exp(-1) + 0.05);
  });

  test('its standard deviation and correlation do not depend on DT', () => {
    for (const dt of [0.125, 2]) {
      const r = buildModel(model('PINK_NOISE(10, 2, 4)', { dt, stopTime: 20000 }), {}).run();
      const s = stats(r.timeSeries.p, 4 / dt);
      expect(s.sd).toBeGreaterThan(1.85);
      expect(s.sd).toBeLessThan(2.15);
      expect(Math.abs(s.autocorr - Math.exp(-1))).toBeLessThan(0.05);
    }
  });

  test('is smoother than white noise: successive values are strongly correlated', () => {
    const r = buildModel(model('PINK_NOISE(0, 1, 10)', { stopTime: 5000 }), {}).run();
    expect(stats(r.timeSeries.p, 1).autocorr).toBeGreaterThan(0.85);
  });

  test('starts at the mean', () => {
    const r = buildModel(model('PINK_NOISE(10, 2, 5)', { stopTime: 10 }), {}).run();
    expect(r.timeSeries.p[0]).toBe(10);
    expect(r.timeSeries.p[1]).not.toBe(10);
  });

  test('stays at the mean when stochastic terms are off', () => {
    const r = buildModel(model('PINK_NOISE(10, 2, 5)', { stopTime: 50, stochasticTerms: false }), {}).run();
    expect(r.timeSeries.p.every(v => v === 10)).toBe(true);
  });

  test('the same seed reproduces the same series; a different seed gives a different one', () => {
    const a = buildModel(model('PINK_NOISE(10, 2, 5)', { stopTime: 100 }), {}).run().timeSeries.p;
    const b = buildModel(model('PINK_NOISE(10, 2, 5)', { stopTime: 100 }), {}).run().timeSeries.p;
    const c = buildModel(model('PINK_NOISE(10, 2, 5)', { stopTime: 100, seed: 4 }), {}).run().timeSeries.p;
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  test('advances once per step under RK4, giving the same series as Euler', () => {
    const rk4 = buildModel(model('PINK_NOISE(10, 2, 5)', { stopTime: 100 }), {}).run().timeSeries.p;
    const euler = buildModel(model('PINK_NOISE(10, 2, 5)', { stopTime: 100, integrationMethod: 'euler' }), {}).run().timeSeries.p;
    expect(rk4).toEqual(euler);
  });

  test('two call sites are independent streams', () => {
    const m = model('PINK_NOISE(0, 1, 5)', { stopTime: 5000 });
    m.auxiliaries.push({ id: 'q', name: 'q', equation: 'PINK_NOISE(0, 1, 5)' });
    const r = buildModel(m, {}).run();
    const p = r.timeSeries.p, q = r.timeSeries.q;
    let c = 0; for (let i = 0; i < p.length; i++) c += p[i] * q[i];
    expect(Math.abs(c / p.length)).toBeLessThan(0.2);
  });

  test('a model using it validates cleanly', () => {
    const { errors } = validateModel(model('PINK_NOISE(10, 2, 5)'));
    expect(errors).toEqual([]);
  });
});

describe('pinkNoiseStep', () => {
  test('skipping k steps at once has the same statistics as k single steps', () => {
    // Lag-k correlation of the exact process is a^k either way; compare
    // the spread of x_k starting from x_0 = 3 (mean 0, sd 1, tau 4, dt 1).
    const n = 20000, k = 6;
    const rngA = createPrng(7), rngB = createPrng(8);
    const single = [], skipped = [];
    for (let i = 0; i < n; i++) {
      let x = 3;
      for (let j = 0; j < k; j++) x = pinkNoiseStep(x, 0, 1, 4, 1, rngA);
      single.push(x);
      skipped.push(pinkNoiseStep(3, 0, 1, 4, 1, rngB, k));
    }
    const m = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
    const v = xs => { const mu = m(xs); return xs.reduce((a, b) => a + (b - mu) ** 2, 0) / xs.length; };
    const a = Math.exp(-k / 4);
    for (const xs of [single, skipped]) {
      expect(Math.abs(m(xs) - 3 * a)).toBeLessThan(0.03);
      expect(Math.abs(v(xs) - (1 - a * a))).toBeLessThan(0.03);
    }
  });

  test('degenerate arguments: sd <= 0 is the mean; tau <= 0 is white noise', () => {
    expect(pinkNoiseStep(5, 1, 0, 3, 1, createPrng(1))).toBe(1);
    const rng = createPrng(2);
    const xs = Array.from({ length: 5000 }, () => pinkNoiseStep(100, 0, 1, 0, 1, rng));
    expect(Math.abs(xs.reduce((a, b) => a + b, 0) / xs.length)).toBeLessThan(0.06);
  });
});

describe('PINK_NOISE interchange', () => {
  test("Vensim's RANDOM PINK NOISE(mean, sd, correlation time, seed) imports as PINK_NOISE, seed dropped with a warning", () => {
    const warnings = [];
    expect(translateXmileEquation('RANDOM PINK NOISE(10, 2, 5, 42)', warnings, 'Vensim')).toBe('PINK_NOISE(10, 2, 5)');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/seed/i);
  });

  test('XMILE export reports that PINK_NOISE has no XMILE equivalent', () => {
    const { report } = modelJsonToXmileWithReport(model('PINK_NOISE(10, 2, 5)'));
    expect(report.review.some(m => /PINK_NOISE/.test(m))).toBe(true);
  });
});
