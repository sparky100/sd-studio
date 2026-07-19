import { describe, test, expect } from 'vitest';
import { computeSliderRange } from '../../src/ui/execute/sliderUtils.js';

describe('computeSliderRange', () => {
  test('uses explicit min/max when both are present and valid', () => {
    expect(computeSliderRange({ value: 5, min: 0, max: 10 })).toEqual({ min: 0, max: 10 });
  });

  test('reverts to fallback when min and max are equal', () => {
    const r = computeSliderRange({ value: 5, min: 5, max: 5 });
    expect(r.min).toBeLessThan(r.max);
  });

  test('fallback: positive value gives 50% above and below', () => {
    const r = computeSliderRange({ value: 100, min: null, max: null });
    expect(r.min).toBe(50);
    expect(r.max).toBe(150);
  });

  test('fallback: value of 0 gives range 0–10', () => {
    const r = computeSliderRange({ value: 0, min: null, max: null });
    expect(r.min).toBe(0);
    expect(r.max).toBe(10);
  });

  test('fallback: negative value mirrors around zero', () => {
    const r = computeSliderRange({ value: -100, min: null, max: null });
    expect(r.min).toBe(-150);
    expect(r.max).toBe(-50);
  });
});
