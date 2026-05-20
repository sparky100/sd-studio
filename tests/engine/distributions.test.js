import { describe, test, expect } from 'vitest';
import { createPrng, sampleNormal, sampleUniform } from '../../src/engine/distributions.js';

describe('createPrng', () => {
  test('same seed → same sequence of 100 values', () => {
    const rng1 = createPrng(42);
    const rng2 = createPrng(42);
    const s1 = Array.from({ length: 100 }, () => rng1());
    const s2 = Array.from({ length: 100 }, () => rng2());
    expect(s1).toEqual(s2);
  });

  test('different seeds → different sequences', () => {
    const rng1 = createPrng(42);
    const rng2 = createPrng(99);
    const s1 = Array.from({ length: 10 }, () => rng1());
    const s2 = Array.from({ length: 10 }, () => rng2());
    expect(s1).not.toEqual(s2);
  });

  test('values are in [0, 1)', () => {
    const rng = createPrng(1);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('sampleNormal', () => {
  test('10000 samples from N(0,1): mean within 0.05, sd within 0.05', () => {
    const rng = createPrng(123);
    const samples = Array.from({ length: 10000 }, () => sampleNormal(0, 1, rng));
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length;
    const sd = Math.sqrt(variance);
    expect(Math.abs(mean)).toBeLessThan(0.05);
    expect(Math.abs(sd - 1)).toBeLessThan(0.05);
  });

  test('sd <= 0 returns mean', () => {
    const rng = createPrng(1);
    expect(sampleNormal(5, 0, rng)).toBe(5);
    expect(sampleNormal(5, -1, rng)).toBe(5);
  });
});

describe('sampleUniform', () => {
  test('10000 samples from U(0,1): mean within 0.01 of 0.5', () => {
    const rng = createPrng(456);
    const samples = Array.from({ length: 10000 }, () => sampleUniform(0, 1, rng));
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.01);
  });

  test('values within bounds', () => {
    const rng = createPrng(1);
    for (let i = 0; i < 1000; i++) {
      const v = sampleUniform(2, 5, rng);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThan(5);
    }
  });

  test('min >= max throws', () => {
    const rng = createPrng(1);
    expect(() => sampleUniform(5, 3, rng)).toThrow();
  });
});
