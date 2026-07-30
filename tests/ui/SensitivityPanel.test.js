import { describe, test, expect } from 'vitest';
import { linspace, buildOverlayChartData, sweepableOverridables } from '../../src/ui/execute/SensitivityPanel.jsx';

describe('linspace', () => {
  test('evenly spaces N values between min and max, inclusive', () => {
    expect(linspace(0, 10, 5)).toEqual([0, 2.5, 5, 7.5, 10]);
  });

  test('a single step returns just the min', () => {
    expect(linspace(3, 9, 1)).toEqual([3]);
  });

  test('two steps returns exactly min and max', () => {
    expect(linspace(1, 5, 2)).toEqual([1, 5]);
  });
});

describe('sweepableOverridables', () => {
  test('excludes boolean constants', () => {
    const overridables = [
      { id: 'c1', name: 'rate', kind: 'Constant', value: 0.5, isBoolean: false },
      { id: 'c2', name: 'flag', kind: 'Constant', value: 1, isBoolean: true },
      { id: 's1', name: 'S', kind: 'Stock (initial)', value: 10 },
    ];
    expect(sweepableOverridables(overridables).map(v => v.id)).toEqual(['c1', 's1']);
  });

  test('returns an empty array when every overridable is boolean', () => {
    const overridables = [{ id: 'c2', name: 'flag', kind: 'Constant', value: 1, isBoolean: true }];
    expect(sweepableOverridables(overridables)).toEqual([]);
  });
});

describe('buildOverlayChartData', () => {
  const runResults = [
    { label: 'low', result: { timeAxis: [0, 1], timeSeries: { out: [1, 2] } } },
    { label: 'high', result: { timeAxis: [0, 1], timeSeries: { out: [10, 20] } } },
    { label: 'failed', error: 'validation error' },
  ];

  test('builds one row per time step with one column per successful run', () => {
    const data = buildOverlayChartData(runResults, 'out');
    expect(data).toEqual([
      { time: 0, low: 1, high: 10 },
      { time: 1, low: 2, high: 20 },
    ]);
  });

  test('failed runs are excluded, not just given null values', () => {
    const data = buildOverlayChartData(runResults, 'out');
    expect(Object.keys(data[0])).not.toContain('failed');
  });

  test('returns an empty array when every run failed', () => {
    const data = buildOverlayChartData([{ label: 'x', error: 'nope' }], 'out');
    expect(data).toEqual([]);
  });
});
