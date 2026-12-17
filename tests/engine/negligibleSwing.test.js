import { describe, test, expect } from 'vitest';
import { isNegligibleSwing } from '../../src/engine/negligibleSwing.js';

describe('isNegligibleSwing', () => {
  test('a billionth on a million is negligible', () => expect(isNegligibleSwing(1e6, 1e6 + 1e-9)).toBe(true));
  test('a constant is negligible', () => expect(isNegligibleSwing(5, 5)).toBe(true));
  test('a 0.1% swing is not', () => expect(isNegligibleSwing(1000, 1001)).toBe(false));
  test('tiny series that moves in proportion is not', () => expect(isNegligibleSwing(1e-9, 2e-9)).toBe(false));
});
