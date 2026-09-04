import { describe, test, expect } from 'vitest';
import { formatConstantBadgeValue, formatDateTick, formatDuration, formatDisplayNumber } from '../../src/ui/shared/charts/formatValue.js';

describe('formatDateTick', () => {
  const JAN_2026 = Date.parse('2026-01-15');
  const DEC_2026 = Date.parse('2026-12-15');
  const MIDDAY = Date.parse('2026-01-15T12:30:00');

  test('falls back to a full date when no time unit is given (backward compatible)', () => {
    expect(formatDateTick(JAN_2026)).toBe('Jan 15, 2026');
    expect(formatDateTick(undefined)).toBe('');
    expect(formatDateTick(NaN)).toBe('');
  });

  test('years show just the year', () => {
    expect(formatDateTick(JAN_2026, 'years')).toBe('2026');
    expect(formatDateTick(DEC_2026, 'years')).toBe('2026');
  });

  test('quarters show the quarter and year', () => {
    expect(formatDateTick(JAN_2026, 'quarters')).toBe('Q1 2026');
    expect(formatDateTick(DEC_2026, 'quarters')).toBe('Q4 2026');
  });

  test('months show month and year', () => {
    expect(formatDateTick(JAN_2026, 'months')).toBe('Jan 2026');
    expect(formatDateTick(DEC_2026, 'months')).toBe('Dec 2026');
  });

  test('weeks and days keep the full date', () => {
    expect(formatDateTick(JAN_2026, 'weeks')).toBe('Jan 15, 2026');
    expect(formatDateTick(JAN_2026, 'days')).toBe('Jan 15, 2026');
  });

  test('seconds include the time of day', () => {
    expect(formatDateTick(MIDDAY, 'seconds')).toBe('Jan 15, 2026 12:30');
  });

  test('unknown units keep the full-date default', () => {
    expect(formatDateTick(JAN_2026, 'unitless')).toBe('Jan 15, 2026');
    expect(formatDateTick(JAN_2026, 'fortnights')).toBe('Jan 15, 2026');
  });
});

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

// The magnitude-scaled convention used by VariableExplorer.jsx's live-
// value column, LiveParameterSliders.jsx, ResultsParametersSection.jsx,
// and (as of the Math.round -> formatDisplayNumber fix) every canvas
// node's scrub-value badge: 2dp below 1, 1dp from 1 to 10 inclusive, 0dp
// above 10 -- no direct unit test existed for this exact contract before,
// only incidental coverage through the components that call it.
describe('formatDisplayNumber', () => {
  test('below 1 (in magnitude) shows 2 decimal places', () => {
    expect(formatDisplayNumber(0.13)).toBe('0.13');
    expect(formatDisplayNumber(0.4)).toBe('0.40');
    expect(formatDisplayNumber(-0.25)).toBe('-0.25');
    expect(formatDisplayNumber(0)).toBe('0.00');
  });

  test('from 1 up to and including 10 shows 1 decimal place', () => {
    expect(formatDisplayNumber(1)).toBe('1.0');
    expect(formatDisplayNumber(4.2)).toBe('4.2');
    expect(formatDisplayNumber(10)).toBe('10.0'); // the >10, not >=10, boundary
    expect(formatDisplayNumber(-4.2)).toBe('-4.2');
  });

  test('above 10 shows 0 decimal places, with thousands separators', () => {
    expect(formatDisplayNumber(10.01)).toBe('10');
    expect(formatDisplayNumber(42.7)).toBe('43');
    expect(formatDisplayNumber(12345)).toBe('12,345');
    expect(formatDisplayNumber(-1234)).toBe('-1,234');
  });

  test('non-finite/non-number values render an em dash', () => {
    expect(formatDisplayNumber(NaN)).toBe('—');
    expect(formatDisplayNumber(Infinity)).toBe('—');
    expect(formatDisplayNumber(undefined)).toBe('—');
    expect(formatDisplayNumber(null)).toBe('—');
    expect(formatDisplayNumber('4')).toBe('—');
  });

  test('exponentialAbove opts into exponential notation past a caller-chosen threshold', () => {
    expect(formatDisplayNumber(200000, { exponentialAbove: 100000 })).toBe('2.00e+5');
    expect(formatDisplayNumber(99999, { exponentialAbove: 100000 })).not.toMatch(/e/);
  });
});

// D: simulation compute-time display in Run History's "Run details" panel.
describe('formatDuration', () => {
  test('sub-second values show whole milliseconds', () => {
    expect(formatDuration(900)).toBe('900ms');
    expect(formatDuration(0)).toBe('0ms');
  });

  test('one second and above shows seconds to 1 decimal, dropping a trailing .0', () => {
    expect(formatDuration(2500)).toBe('2.5s');
    expect(formatDuration(3000)).toBe('3s');
  });

  test('missing/invalid values (older saved runs, or a run with no meta) render "—", never "undefinedms"', () => {
    expect(formatDuration(undefined)).toBe('—');
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(NaN)).toBe('—');
    expect(formatDuration(-5)).toBe('—');
  });
});
