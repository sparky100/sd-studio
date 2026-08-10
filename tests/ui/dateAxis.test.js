import { describe, test, expect } from 'vitest';
import { dateAxisProps, xAxisLabel, canUseCalendarDates } from '../../src/ui/shared/charts/dateAxis.js';

// Pure-function tests for the calendar x-axis config shared by every results
// chart (ResultsChart spreads dateAxisProps into its XAxis; callers derive
// xLabels through xAxisLabel). The tick-thinning/angle policy lives here so
// it's testable without mounting Recharts (which renders nothing under jsdom
// anyway — see ResultsChart.test.jsx's note about ResponsiveContainer).

describe('dateAxisProps — tick thinning + angled labels for date axes', () => {
  test('is a no-op for simulation time: a plain time axis keeps Recharts defaults unchanged', () => {
    expect(dateAxisProps(false)).toEqual({});
  });

  test('date mode thins ticks: preserves first/last ticks and enforces a minimum gap between labels', () => {
    const p = dateAxisProps(true);
    expect(p.interval).toBe('preserveStartEnd');
    expect(p.minTickGap).toBeGreaterThan(0);
  });

  test('date mode tilts the labels and reserves axis room for the tilted text', () => {
    const p = dateAxisProps(true);
    expect(p.angle).toBeLessThan(0); // tilted, so neighbours overlap vertically, not horizontally
    expect(p.textAnchor).toBe('end');
    expect(p.height).toBeGreaterThan(0); // extra axis height so tilted labels aren't clipped
    expect(p.tickMargin).toBeGreaterThan(0);
  });

  test('a number-type date axis (fixed xDomain, e.g. Flow replay scrub) gets an explicit tickCount — interval/minTickGap are ignored there', () => {
    const p = dateAxisProps(true, { isNumberAxis: true });
    expect(p.tickCount).toBeGreaterThan(0);
    expect(p.interval).toBe('preserveStartEnd');
  });

  test('date mode is not applied when dateMode is false even for a number-type axis', () => {
    expect(dateAxisProps(false, { isNumberAxis: true })).toEqual({});
  });
});

describe('xAxisLabel', () => {
  test('"Date" when the chart is showing actual dates', () => {
    expect(xAxisLabel({ timeUnit: 'years' }, true)).toBe('Date');
    expect(xAxisLabel({}, true)).toBe('Date');
  });

  test('"Time (unit)" when simulation time is shown and the model has a named time unit', () => {
    expect(xAxisLabel({ timeUnit: 'years' }, false)).toBe('Time (years)');
    expect(xAxisLabel({ timeUnit: 'months' }, false)).toBe('Time (months)');
  });

  test('plain "Time" for a unitless model (or one with no time unit at all)', () => {
    expect(xAxisLabel({ timeUnit: 'unitless' }, false)).toBe('Time');
    expect(xAxisLabel({}, false)).toBe('Time');
    expect(xAxisLabel(undefined, false)).toBe('Time');
  });
});

describe('canUseCalendarDates', () => {
  test('true when the engine would enable calendar mode (Start Date + calendar-capable unit)', () => {
    expect(canUseCalendarDates({ startDate: '2026-01-01', timeUnit: 'years' })).toBe(true);
  });

  test('false for a unitless model even with a Start Date set', () => {
    expect(canUseCalendarDates({ startDate: '2026-01-01', timeUnit: 'unitless' })).toBe(false);
  });

  test('false when no Start Date is set', () => {
    expect(canUseCalendarDates({ timeUnit: 'years' })).toBe(false);
  });

  test('false for a missing/empty config', () => {
    expect(canUseCalendarDates(undefined)).toBe(false);
    expect(canUseCalendarDates({})).toBe(false);
  });
});
