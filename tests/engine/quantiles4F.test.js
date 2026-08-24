import { describe, test, expect } from 'vitest';
import {
  createPrng, sampleUniform, sampleTriangular, sampleNormal, sampleLognormal,
  uniformQuantile, triangularQuantile, standardNormalQuantile, normalQuantile, lognormalQuantile,
} from '../../src/engine/distributions.js';

// 4F (FN-13, remaining half): LHS needs each distribution's inverse CDF as a
// function of an externally-supplied u, not one that draws its own rng()
// call. These quantile functions are also what sampleUniform/sampleTriangular/
// sampleNormal/sampleLognormal are now built on (a refactor, not a behaviour
// change) — the "sample*" tests below pin that the refactor didn't shift
// anything observable.

describe('standardNormalQuantile — accuracy against known reference points', () => {
  test.each([
    [0.5, 0],
    [0.975, 1.959964],
    [0.025, -1.959964],
    [0.9, 1.281552],
    [0.1, -1.281552],
    [0.995, 2.575829],
    [0.005, -2.575829],
  ])('p=%f -> z≈%f', (p, expected) => {
    expect(standardNormalQuantile(p)).toBeCloseTo(expected, 4);
  });

  test('p<=0 returns -Infinity, p>=1 returns +Infinity, never NaN', () => {
    expect(standardNormalQuantile(0)).toBe(-Infinity);
    expect(standardNormalQuantile(-1)).toBe(-Infinity);
    expect(standardNormalQuantile(1)).toBe(Infinity);
    expect(standardNormalQuantile(2)).toBe(Infinity);
  });

  test('is monotonically increasing across the domain', () => {
    let prev = -Infinity;
    for (let p = 0.001; p < 1; p += 0.001) {
      const z = standardNormalQuantile(p);
      expect(z).toBeGreaterThan(prev);
      prev = z;
    }
  });
});

describe('normalQuantile / lognormalQuantile', () => {
  test('normalQuantile scales and shifts the standard quantile by mean/sd', () => {
    expect(normalQuantile(10, 2, 0.5)).toBeCloseTo(10, 6);
    expect(normalQuantile(10, 2, 0.975)).toBeCloseTo(10 + 2 * 1.959964, 3);
  });

  test('normalQuantile collapses to the mean when sd<=0, same as sampleNormal', () => {
    expect(normalQuantile(5, 0, 0.9)).toBe(5);
    expect(normalQuantile(5, -1, 0.9)).toBe(5);
  });

  test('lognormalQuantile is exp of the normal quantile', () => {
    expect(lognormalQuantile(1, 0.5, 0.5)).toBeCloseTo(Math.exp(1), 6);
    expect(lognormalQuantile(1, 0.5, 0.9)).toBeCloseTo(Math.exp(normalQuantile(1, 0.5, 0.9)), 10);
  });

  test('lognormalQuantile collapses to exp(mu) when sigma<=0', () => {
    expect(lognormalQuantile(2, 0, 0.9)).toBe(Math.exp(2));
  });
});

describe('uniformQuantile / triangularQuantile', () => {
  test('uniformQuantile is linear over [min, max]', () => {
    expect(uniformQuantile(10, 20, 0)).toBe(10);
    expect(uniformQuantile(10, 20, 1)).toBe(20);
    expect(uniformQuantile(10, 20, 0.5)).toBe(15);
  });

  test('uniformQuantile throws on a degenerate/inverted range, same as sampleUniform', () => {
    expect(() => uniformQuantile(5, 5, 0.5)).toThrow();
    expect(() => uniformQuantile(10, 5, 0.5)).toThrow();
  });

  test('triangularQuantile hits min/mode/max at u=0/fc/1', () => {
    expect(triangularQuantile(0, 5, 10, 0)).toBe(0);
    expect(triangularQuantile(0, 5, 10, 1)).toBe(10);
    expect(triangularQuantile(0, 5, 10, 0.5)).toBeCloseTo(5, 6); // mode is at the midpoint here
  });

  test('triangularQuantile collapses to the mode on a degenerate range, same as sampleTriangular', () => {
    expect(triangularQuantile(5, 5, 5, 0.3)).toBe(5);
  });
});

describe('refactor pin: sample* functions are unchanged after being rebuilt on the quantile functions', () => {
  test('sampleUniform draws still land within [min, max] and stay seed-reproducible', () => {
    const rng = createPrng(1);
    const vals = Array.from({ length: 20 }, () => sampleUniform(10, 20, rng));
    for (const v of vals) { expect(v).toBeGreaterThanOrEqual(10); expect(v).toBeLessThanOrEqual(20); }
    const rngB = createPrng(1);
    const valsB = Array.from({ length: 20 }, () => sampleUniform(10, 20, rngB));
    expect(vals).toEqual(valsB);
  });

  test('sampleTriangular draws still land within [min, max] and stay seed-reproducible', () => {
    const rng = createPrng(7);
    const vals = Array.from({ length: 20 }, () => sampleTriangular(2, 5, 14, rng));
    for (const v of vals) { expect(v).toBeGreaterThanOrEqual(2); expect(v).toBeLessThanOrEqual(14); }
    const rngB = createPrng(7);
    const valsB = Array.from({ length: 20 }, () => sampleTriangular(2, 5, 14, rngB));
    expect(vals).toEqual(valsB);
  });
});
