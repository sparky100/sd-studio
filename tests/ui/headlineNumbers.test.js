import { describe, it, expect } from 'vitest';
import { finalValueOf } from '../../src/ui/published/PublishedCaseComparison.jsx';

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
