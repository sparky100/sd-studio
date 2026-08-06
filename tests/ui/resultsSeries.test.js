import { describe, test, expect } from 'vitest';
import { computeDefaultHiddenKeys, expandSeries, buildChartData } from '../../src/ui/execute/resultsSeries.js';

const seriesList = [
  { key: 's1', id: 's1' }, { key: 'f1', id: 'f1' }, { key: 'a1', id: 'a1' },
  { key: 'sub::east', id: 'sub' }, { key: 'sub::west', id: 'sub' },
];

describe('computeDefaultHiddenKeys', () => {
  test('hides every series whose id is not in outputVariables', () => {
    const hidden = computeDefaultHiddenKeys(seriesList, ['s1']);
    expect(hidden).toEqual(new Set(['f1', 'a1', 'sub::east', 'sub::west']));
  });

  test('keeps every element of a subscripted variable together when its id is in outputVariables', () => {
    const hidden = computeDefaultHiddenKeys(seriesList, ['sub']);
    expect(hidden.has('sub::east')).toBe(false);
    expect(hidden.has('sub::west')).toBe(false);
    expect(hidden.has('s1')).toBe(true);
  });

  test('falls back to nothing hidden when outputVariables is absent', () => {
    expect(computeDefaultHiddenKeys(seriesList, undefined)).toEqual(new Set());
  });

  test('falls back to nothing hidden when outputVariables is empty', () => {
    expect(computeDefaultHiddenKeys(seriesList, [])).toEqual(new Set());
  });
});

describe('expandSeries', () => {
  test('a scalar variable produces one series with no element', () => {
    const model = { stocks: [{ id: 's1', name: 'Stock', units: 'u' }], flows: [], auxiliaries: [] };
    const result = { timeSeries: { s1: [1, 2, 3] } };
    expect(expandSeries(result, model)).toEqual([{ key: 's1', id: 's1', element: null, label: 'Stock', unit: 'u' }]);
  });

  test('a single-dimension subscripted variable expands into one series per element (unchanged, single-dim regression)', () => {
    const model = {
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
      stocks: [{ id: 's1', name: 'Stock', units: 'u', subscript: 'region' }],
      flows: [], auxiliaries: [],
    };
    const result = { timeSeries: { s1: [{ East: 1, West: 2 }] } };
    expect(expandSeries(result, model)).toEqual([
      { key: 's1::East', id: 's1', element: 'East', label: 'Stock[East]', unit: 'u' },
      { key: 's1::West', id: 's1', element: 'West', label: 'Stock[West]', unit: 'u' },
    ]);
  });

  test('a 2-dimensional subscripted variable expands into one series per composite element', () => {
    const model = {
      subscriptRanges: [
        { id: 'region', name: 'Region', elements: ['East', 'West'] },
        { id: 'product', name: 'Product', elements: ['Widget'] },
      ],
      stocks: [{ id: 's1', name: 'Stock', units: 'u', subscripts: ['region', 'product'] }],
      flows: [], auxiliaries: [],
    };
    const result = { timeSeries: { s1: [{ 'East|Widget': 1, 'West|Widget': 2 }] } };
    expect(expandSeries(result, model)).toEqual([
      { key: 's1::East|Widget', id: 's1', element: 'East|Widget', label: 'Stock[East, Widget]', unit: 'u' },
      { key: 's1::West|Widget', id: 's1', element: 'West|Widget', label: 'Stock[West, Widget]', unit: 'u' },
    ]);
  });

  test('buildChartData reads a composite-key element out of the raw per-step object correctly', () => {
    const model = {
      subscriptRanges: [
        { id: 'region', name: 'Region', elements: ['East', 'West'] },
        { id: 'product', name: 'Product', elements: ['Widget'] },
      ],
      stocks: [{ id: 's1', name: 'Stock', units: 'u', subscripts: ['region', 'product'] }],
      flows: [], auxiliaries: [],
    };
    const result = {
      timeAxis: [0, 1],
      timeSeries: { s1: [{ 'East|Widget': 10 }, { 'East|Widget': 20 }] },
    };
    const seriesList = expandSeries(result, model).filter(s => s.element === 'East|Widget');
    const data = buildChartData(result, seriesList, {});
    expect(data.map(r => r['s1::East|Widget'])).toEqual([10, 20]);
  });
});
