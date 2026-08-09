import { describe, test, expect } from 'vitest';
import { formatConstantBadgeValue } from '../../src/ui/shared/charts/formatValue.js';

describe('formatConstantBadgeValue', () => {
  test('short values render exactly as typed', () => {
    expect(formatConstantBadgeValue(200)).toBe('200');
    expect(formatConstantBadgeValue(0.1)).toBe('0.1');
    expect(formatConstantBadgeValue(-5)).toBe('-5');
    expect(formatConstantBadgeValue(0)).toBe('0');
    expect(formatConstantBadgeValue(100000)).toBe('100000'); // 6 chars — fits the badge
  });

  test('a value right at the budget boundary stays raw', () => {
    expect(formatConstantBadgeValue(123456789)).toBe('123456789'); // 9 chars
  });

  test('long numeric values switch to exponential notation so they cannot overflow the badge', () => {
    expect(formatConstantBadgeValue(1234567890123)).toBe('1.23e+12');
    expect(formatConstantBadgeValue(0.123456789)).toBe('1.23e-1');
    expect(formatConstantBadgeValue(-1234567890123)).toBe('-1.23e+12');
    expect(formatConstantBadgeValue(9.9e20)).toBe('9.90e+20');
  });

  test('a value already in compact form fits and is left alone', () => {
    expect(formatConstantBadgeValue(1e21)).toBe('1e+21'); // String(1e21) is 5 chars
    expect(formatConstantBadgeValue(1e-7)).toBe('1e-7');
  });

  test('a custom budget is honored', () => {
    expect(formatConstantBadgeValue(12345, { maxChars: 4 })).toBe('1.23e+4');
    expect(formatConstantBadgeValue(12345, { maxChars: 5 })).toBe('12345');
  });

  test('non-scalar and non-finite values return null so the badge line can be omitted', () => {
    expect(formatConstantBadgeValue({ North: 1, South: 2 })).toBeNull(); // subscripted constant
    expect(formatConstantBadgeValue(NaN)).toBeNull();
    expect(formatConstantBadgeValue(Infinity)).toBeNull();
    expect(formatConstantBadgeValue(-Infinity)).toBeNull();
    expect(formatConstantBadgeValue(null)).toBeNull();
    expect(formatConstantBadgeValue(undefined)).toBeNull();
  });
});
