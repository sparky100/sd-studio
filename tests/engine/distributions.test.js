import { describe, test, expect } from 'vitest'
import { createPrng, sampleNormal, sampleUniform } from '../../src/engine/distributions.js'

describe('createPrng', () => {
  test('same seed produces same sequence of 100 values', () => {
    const rng1 = createPrng(42)
    const rng2 = createPrng(42)
    const seq1 = Array.from({ length: 100 }, () => rng1())
    const seq2 = Array.from({ length: 100 }, () => rng2())
    expect(seq1).toEqual(seq2)
  })

  test('different seeds produce different sequences', () => {
    const rng1 = createPrng(1)
    const rng2 = createPrng(2)
    const seq1 = Array.from({ length: 100 }, () => rng1())
    const seq2 = Array.from({ length: 100 }, () => rng2())
    expect(seq1).not.toEqual(seq2)
  })

  test('values are in range [0, 1)', () => {
    const rng = createPrng(123)
    for (let i = 0; i < 1000; i++) {
      const v = rng()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('sampleNormal', () => {
  test('10000 samples from N(0,1) have mean within 0.05 of 0', () => {
    const rng = createPrng(999)
    const samples = Array.from({ length: 10000 }, () => sampleNormal(0, 1, rng))
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length
    expect(Math.abs(mean)).toBeLessThan(0.05)
  })

  test('10000 samples from N(0,1) have sd within 0.05 of 1', () => {
    const rng = createPrng(999)
    const samples = Array.from({ length: 10000 }, () => sampleNormal(0, 1, rng))
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length
    const variance = samples.reduce((sum, x) => sum + (x - mean) ** 2, 0) / samples.length
    const sd = Math.sqrt(variance)
    expect(Math.abs(sd - 1)).toBeLessThan(0.05)
  })

  test('sd <= 0 returns mean', () => {
    const rng = createPrng(1)
    expect(sampleNormal(5, 0, rng)).toBe(5)
    expect(sampleNormal(5, -1, rng)).toBe(5)
  })

  test('never returns NaN', () => {
    const rng = createPrng(7)
    for (let i = 0; i < 1000; i++) {
      const v = sampleNormal(0, 1, rng)
      expect(Number.isNaN(v)).toBe(false)
    }
  })
})

describe('sampleUniform', () => {
  test('10000 samples from U(0,1) have mean within 0.01 of 0.5', () => {
    const rng = createPrng(888)
    const samples = Array.from({ length: 10000 }, () => sampleUniform(0, 1, rng))
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.01)
  })

  test('values are within [min, max)', () => {
    const rng = createPrng(55)
    for (let i = 0; i < 1000; i++) {
      const v = sampleUniform(10, 20, rng)
      expect(v).toBeGreaterThanOrEqual(10)
      expect(v).toBeLessThan(20)
    }
  })

  test('min >= max throws', () => {
    const rng = createPrng(1)
    expect(() => sampleUniform(5, 5, rng)).toThrow()
    expect(() => sampleUniform(10, 5, rng)).toThrow()
  })
})
