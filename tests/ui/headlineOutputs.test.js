import { describe, test, expect } from 'vitest';
import {
  headlineChoices, headlineSeriesFor, selectedHeadlineIds, withHeadlineOutputs,
} from '../../src/ui/execute/headlineOutputs.js';
import { ALL_SEGMENTS } from '../../src/ui/execute/resultsSeries.js';

const model = {
  stocks: [
    { id: 's1', name: 'Customers', units: 'people' },
    { id: 's2', name: 'Cash', units: '£' },
  ],
  flows: [{ id: 'f1', name: 'Churn', units: 'people/year' }],
  auxiliaries: [{ id: 'a1', name: 'Cost per person', units: '£/person' }],
  constants: [{ id: 'c1', name: 'Not a result' }],
};

const series = [
  { key: 's1', id: 's1', element: null, label: 'Customers', unit: 'people' },
  { key: 's2', id: 's2', element: null, label: 'Cash', unit: '£' },
  { key: 'f1', id: 'f1', element: null, label: 'Churn', unit: 'people/year' },
  { key: 'a1', id: 'a1', element: null, label: 'Cost per person', unit: '£/person' },
  { key: 's1::East', id: 's1', element: 'East', label: 'Customers[East]', unit: 'people' },
  { key: 's1::West', id: 's1', element: 'West', label: 'Customers[West]', unit: 'people' },
  {
    key: 's1::' + ALL_SEGMENTS, id: 's1', element: ALL_SEGMENTS, aggregate: 'sum',
    elements: ['East', 'West'], label: 'Customers (all segments)', unit: 'people',
  },
];

describe('headlineOutputs — the selection', () => {
  test('is empty when the model has none, and sanitises duplicates/blank/stale ids', () => {
    expect(selectedHeadlineIds(model)).toEqual([]);
    expect(selectedHeadlineIds({ ...model, headlineOutputs: ['s1', 's1', '', null, 's2', 'gone'] })).toEqual(['s1', 's2']);
    expect(selectedHeadlineIds({ ...model, headlineOutputs: 'not-an-array' })).toEqual([]);
  });

  test('writes the chosen ids in order, and removes the key when nothing is chosen', () => {
    const chosen = withHeadlineOutputs(model, ['s2', 's1', 's2']);
    expect(chosen.headlineOutputs).toEqual(['s2', 's1']);
    expect(withHeadlineOutputs(chosen, []).headlineOutputs).toBeUndefined();
    // It never touches the Outputs list.
    expect(chosen.experimentDefaults).toEqual(model.experimentDefaults);
  });

  test('offers the recorded variables, not constants', () => {
    expect(headlineChoices(model).map(v => v.id)).toEqual(['s1', 's2', 'f1', 'a1']);
  });
});

describe('headlineOutputs — the series the strip reads', () => {
  test('follows the author\'s order, not the model order', () => {
    const flat = series.filter(s => s.element == null);
    expect(headlineSeriesFor(flat, { ...model, headlineOutputs: ['a1', 's1'] }).map(s => s.id))
      .toEqual(['a1', 's1']);
  });

  test('is independent of the Outputs list', () => {
    const flat = series.filter(s => s.element == null);
    const m = { ...model, headlineOutputs: ['s1'], experimentDefaults: { outputVariables: ['s2'] } };
    expect(headlineSeriesFor(flat, m).map(s => s.id)).toEqual(['s1']);
  });

  test('contains every element of a selected subscripted variable (the caller has already scoped the segment)', () => {
    const m = { ...model, headlineOutputs: ['s1'] };
    expect(headlineSeriesFor(series, m).map(s => s.key)).toEqual(['s1', 's1::East', 's1::West', 's1::' + ALL_SEGMENTS]);
  });

  test('skips a chosen id the run did not record', () => {
    expect(headlineSeriesFor(series, { ...model, headlineOutputs: ['gone', 's2'] }).map(s => s.key)).toEqual(['s2']);
  });

  test('has no fallback: an empty selection shows no headlines', () => {
    expect(headlineSeriesFor(series, model)).toEqual([]);
  });
});
