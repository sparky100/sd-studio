import { describe, test, expect } from 'vitest';
import {
  isCalendarModeEnabled, dayCountForTime, dateForTime, wholeDayCountForTime,
} from '../../src/engine/calendarTime.js';

describe('isCalendarModeEnabled', () => {
  test('false when startDate is absent', () => {
    expect(isCalendarModeEnabled({})).toBe(false);
    expect(isCalendarModeEnabled(undefined)).toBe(false);
  });

  test('false when startDate is null', () => {
    expect(isCalendarModeEnabled({ startDate: null })).toBe(false);
  });

  test('true for a valid ISO date string', () => {
    expect(isCalendarModeEnabled({ startDate: '2026-01-01' })).toBe(true);
  });

  test('false for an invalid date string', () => {
    expect(isCalendarModeEnabled({ startDate: 'not-a-date' })).toBe(false);
  });
});

describe('dayCountForTime', () => {
  test('unitless → null', () => {
    expect(dayCountForTime(10, 'unitless')).toBeNull();
  });

  test('unknown timeUnit → null', () => {
    expect(dayCountForTime(10, undefined)).toBeNull();
  });

  test('days: 1:1 conversion', () => {
    expect(dayCountForTime(10, 'days')).toBe(10);
  });

  test('weeks: ×7', () => {
    expect(dayCountForTime(2, 'weeks')).toBe(14);
  });

  test('months: ~30.44 days/unit', () => {
    expect(dayCountForTime(1, 'months')).toBeCloseTo(30.4368, 3);
  });

  test('years: ~365.24 days/unit', () => {
    expect(dayCountForTime(1, 'years')).toBeCloseTo(365.2425, 3);
  });
});

describe('dateForTime', () => {
  test('null when startDate is falsy', () => {
    expect(dateForTime(null, 10, 'days')).toBeNull();
  });

  test('null when timeUnit has no calendar meaning', () => {
    expect(dateForTime('2026-01-01', 10, 'unitless')).toBeNull();
  });

  test('adds the correct number of days for days unit', () => {
    const d = dateForTime('2026-01-01', 10, 'days');
    expect(d.format('YYYY-MM-DD')).toBe('2026-01-11');
  });

  test('adds the correct number of days for weeks unit', () => {
    const d = dateForTime('2026-01-01', 2, 'weeks');
    expect(d.format('YYYY-MM-DD')).toBe('2026-01-15');
  });
});

describe('wholeDayCountForTime', () => {
  test('null when timeUnit has no calendar meaning', () => {
    expect(wholeDayCountForTime(10, 'unitless')).toBeNull();
  });

  test('rounds fractional day counts to the nearest whole day', () => {
    expect(wholeDayCountForTime(0.25, 'weeks')).toBe(2); // 0.25 * 7 = 1.75 → 2
  });

  test('matches dayCountForTime for whole-day units (days)', () => {
    expect(wholeDayCountForTime(5, 'days')).toBe(dayCountForTime(5, 'days'));
  });
});
