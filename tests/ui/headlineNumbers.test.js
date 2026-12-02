import { describe, it, expect } from 'vitest';
import { labelWithUnit } from '../../src/ui/shared/charts/formatValue.js';
import { finalValueOf, headlineHeader } from '../../src/ui/published/PublishedCaseComparison.jsx';

// An engine result: a time axis and a value per time step, per variable.
const result = {
  timeAxis: [0, 1, 2],
  timeSeries: {
    accounts: [100, 150, 250],
    rate: [{ north: 1, south: 2 }, { north: 3, south: 4 }, { north: 5, south: 6 }],
    gap: [1, null, null],
  },
};

describe('finalValueOf', () => {
  it('is the value at the last time step of the run', () => {
    expect(finalValueOf(result, { id: 'accounts', element: null })).toBe(250);
  });

  it('reads one segment of a subscripted output at the end', () => {
    expect(finalValueOf(result, { id: 'rate', element: 'south' })).toBe(6);
  });

  it('is null when the run ends without a value, rather than an earlier one', () => {
    expect(finalValueOf(result, { id: 'gap', element: null })).toBeNull();
  });

  it('is null for a run with no time axis', () => {
    expect(finalValueOf({}, { id: 'accounts', element: null })).toBeNull();
  });
});

describe('headline column headers carry the unit', () => {
  it('puts the variable unit in brackets after the name', () => {
    expect(headlineHeader({ label: 'Waiting time', unit: 'year' }, { units: 'year' })).toBe('Waiting time (year)');
    expect(headlineHeader({ label: 'Public spending', unit: '£' }, { units: '£' })).toBe('Public spending (£)');
  });

  it('falls back to the variable when the series has no unit', () => {
    expect(headlineHeader({ label: 'Installed homes' }, { units: 'home' })).toBe('Installed homes (home)');
  });

  it('has no brackets for a variable with no unit, or a dimensionless one', () => {
    expect(headlineHeader({ label: 'Score' }, {})).toBe('Score');
    expect(headlineHeader({ label: 'Share', unit: 'dimensionless' }, { units: 'dimensionless' })).toBe('Share');
    expect(headlineHeader({ label: 'Ratio', unit: '1' }, undefined)).toBe('Ratio');
  });

  it('does not repeat a percent unit the cells already show', () => {
    expect(headlineHeader({ label: 'Uptake', unit: 'fraction' }, { units: 'fraction', displayAsPercent: true })).toBe('Uptake');
  });
});

describe('labelWithUnit', () => {
  it('does not duplicate a unit the name already says', () => {
    expect(labelWithUnit('Delay in years', 'years')).toBe('Delay in years');
    expect(labelWithUnit('Cost (£)', '£')).toBe('Cost (£)');
    expect(labelWithUnit('Price £/MWh', '£/MWh')).toBe('Price £/MWh');
  });

  it('only counts a word unit as a whole word', () => {
    expect(labelWithUnit('Yearly orders', 'year')).toBe('Yearly orders (year)');
  });
});
