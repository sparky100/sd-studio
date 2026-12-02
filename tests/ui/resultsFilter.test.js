import { describe, test, expect } from 'vitest';
import {
  filterSeries, isFilterActive, kindOfVariable, matchesResultFilter, subModelChoicesFor,
} from '../../src/ui/execute/resultsFilter.js';

const model = {
  subModels: [{ id: 'sm1', name: 'Customers' }, { id: 'sm2', name: 'Cash' }],
  stocks: [
    { id: 's1', name: 'Customers', subModelId: 'sm1' },
    { id: 's2', name: 'Cash', subModelId: 'sm2' },
    { id: 's3', name: 'Other stock' },
  ],
  flows: [{ id: 'f1', name: 'Churn', subModelId: 'sm1' }],
  auxiliaries: [{ id: 'a1', name: 'Unit rate', subModelId: 'sm2' }],
};

const series = [
  { key: 's1', id: 's1', label: 'Customers' },
  { key: 's1::East', id: 's1', label: 'Customers[East]' },
  { key: 's2', id: 's2', label: 'Cash' },
  { key: 's3', id: 's3', label: 'Other stock' },
  { key: 'f1', id: 'f1', label: 'Churn' },
  { key: 'a1', id: 'a1', label: 'Unit rate' },
];

describe('resultsFilter — kind and sub-model', () => {
  test('resolves the kind of a recorded variable, and null for an unknown id', () => {
    expect(kindOfVariable('s1', model)).toBe('stock');
    expect(kindOfVariable('f1', model)).toBe('flow');
    expect(kindOfVariable('a1', model)).toBe('auxiliary');
    expect(kindOfVariable('gone', model)).toBeNull();
  });

  test('offers only the sub-models that occur, in model order, plus unassigned when needed', () => {
    expect(subModelChoicesFor(series, model)).toEqual([
      { id: 'sm1', label: 'Customers' },
      { id: 'sm2', label: 'Cash' },
      { id: 'none', label: 'Not in a sub-model' },
    ]);
    expect(subModelChoicesFor(series.filter(s => s.id === 's1'), model)).toEqual([
      { id: 'sm1', label: 'Customers' },
    ]);
    expect(subModelChoicesFor(series, { ...model, subModels: [] })).toEqual([]);
  });

  test('filters by kind, including element series of the underlying variable', () => {
    const out = filterSeries(series, model, { kind: 'stock' });
    expect(out.map(s => s.key)).toEqual(['s1', 's1::East', 's2', 's3']);
    // An unknown kind never silently matches everything.
    expect(filterSeries(series, model, { kind: 'auxiliary' }).map(s => s.key)).toEqual(['a1']);
  });

  test('filters by sub-model, with "none" meaning unassigned only', () => {
    expect(filterSeries(series, model, { subModelId: 'sm1' }).map(s => s.key)).toEqual(['s1', 's1::East', 'f1']);
    expect(filterSeries(series, model, { subModelId: 'none' }).map(s => s.key)).toEqual(['s3']);
    expect(filterSeries(series, model, { subModelId: 'missing' })).toEqual([]);
  });
});

describe('resultsFilter — the name search', () => {
  test('ignores case and reads underscores, hyphens and spaces as one space', () => {
    expect(matchesResultFilter(series[5], model, { query: 'UNIT_rate' })).toBe(true);
    expect(matchesResultFilter({ key: 'x', id: 'x', label: 'unit rate' }, model, { query: 'unit-rate' })).toBe(true);
    expect(matchesResultFilter(series[1], model, { query: 'east' })).toBe(true);
    expect(matchesResultFilter(series[0], model, { query: 'east' })).toBe(false);
  });

  test('combines name, sub-model and kind', () => {
    expect(matchesResultFilter(series[1], model, { query: 'custom', subModelId: 'sm1', kind: 'stock' })).toBe(true);
    expect(matchesResultFilter(series[1], model, { query: 'custom', subModelId: 'sm2', kind: 'stock' })).toBe(false);
    expect(matchesResultFilter(series[1], model, { query: 'custom', subModelId: 'sm1', kind: 'flow' })).toBe(false);
  });

  test('an empty filter matches everything; isFilterActive tells the two states apart', () => {
    expect(filterSeries(series, model, {})).toHaveLength(series.length);
    expect(isFilterActive({})).toBe(false);
    expect(isFilterActive({ query: 'cash' })).toBe(true);
    expect(isFilterActive({ kind: 'flow' })).toBe(true);
    expect(isFilterActive({ subModelId: 'sm1' })).toBe(true);
  });
});
