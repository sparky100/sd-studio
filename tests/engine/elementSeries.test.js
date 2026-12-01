import { describe, test, expect } from 'vitest';
import { seriesByElement } from '../../src/engine/elementSeries.js';

const model = {
  name: 'Segments',
  subscriptRanges: [
    { id: 'region', name: 'Region', elements: ['East', 'West'] },
    { id: 'product', name: 'Product', elements: ['Widget'] },
  ],
  stocks: [{ id: 'customers', name: 'Customers', units: 'people', initialEquation: '0', subscripts: ['region'] }],
  flows: [{ id: 'new', name: 'New customers', units: 'people/year', equation: '0', subscripts: ['region'] }],
  auxiliaries: [
    { id: 'total', name: 'Total', units: 'people', equation: 'SUM(customers)' },
    { id: 'price', name: 'Price', units: '£', equation: '0', subscripts: ['region', 'product'] },
  ],
  constants: [],
};

const result = (series) => ({ timeAxis: [0, 1, 2], timeSeries: series });

describe('seriesByElement', () => {
  test('a scalar variable is one series, with no element', () => {
    const out = seriesByElement(result({ total: [1, 2, 3] }), model, 'total');
    expect(out).toEqual([{ id: 'total', name: 'Total', element: null, label: 'Total', units: 'people', values: [1, 2, 3] }]);
  });

  test('a subscripted variable is one series per declared element, in the model\'s order', () => {
    const out = seriesByElement(result({ customers: [{ West: 5, East: 1 }, { West: 6, East: 2 }, { West: 7, East: 3 }] }), model, 'customers');
    expect(out.map(s => s.label)).toEqual(['Customers[East]', 'Customers[West]']);
    expect(out.map(s => s.element)).toEqual(['East', 'West']);
    expect(out[0].values).toEqual([1, 2, 3]);
    expect(out[1].values).toEqual([5, 6, 7]);
    expect(out.every(s => s.units === 'people')).toBe(true);
  });

  test('a two-dimensional element keeps its composite key and a readable label', () => {
    const out = seriesByElement(result({ price: [{ 'East|Widget': 2 }, { 'East|Widget': 3 }] }), model, 'price');
    // Both combinations of Region × Product are declared, so both are blocks;
    // the one the run did not record reads NaN rather than 0.
    expect(out.map(s => s.element)).toEqual(['East|Widget', 'West|Widget']);
    expect(out[0].label).toBe('Price[East, Widget]');
    expect(out[0].values).toEqual([2, 3]);
    expect(out[1].values.every(Number.isNaN)).toBe(true);
  });

  test('a single-element range is still one labelled element', () => {
    const one = { ...model, subscriptRanges: [{ id: 'region', name: 'Region', elements: ['Only'] }], auxiliaries: [] };
    const out = seriesByElement(result({ customers: [{ Only: 4 }, { Only: 5 }] }), one, 'customers');
    expect(out).toHaveLength(1);
    expect(out[0].label).toBe('Customers[Only]');
    expect(out[0].values).toEqual([4, 5]);
  });

  test('a variable the model no longer carries falls back to the elements the run recorded', () => {
    const out = seriesByElement(result({ gone: [{ B: 2, A: 1 }] }), model, 'gone');
    // Recorded order (the run's own), not sorted or guessed.
    expect(out.map(s => s.label)).toEqual(['gone[B]', 'gone[A]']);
    expect(out.map(s => s.element)).toEqual(['B', 'A']);
    expect(out[0].values).toEqual([2]);
  });

  test('a variable the run did not record gives nothing, not zeroes', () => {
    expect(seriesByElement(result({}), model, 'customers')).toEqual([]);
    expect(seriesByElement(result({ total: [] }), model, 'total')).toEqual([]);
    expect(seriesByElement(null, model, 'total')).toEqual([]);
    expect(seriesByElement(undefined, model, 'total')).toEqual([]);
  });

  test('a missing value in a step is NaN, so a gap is not read as zero', () => {
    const out = seriesByElement(result({ customers: [{ East: 1 }, null, { East: 3 }] }), model, 'customers');
    expect(out[0].values[0]).toBe(1);
    expect(out[0].values[1]).toBeNaN();
    expect(out[0].values[2]).toBe(3);
    expect(out[1].values).toEqual([NaN, NaN, NaN]);
  });

  test('a stored null in a scalar series reads as 0, as it always has', () => {
    expect(seriesByElement(result({ total: [1, null, 3] }), model, 'total')[0].values).toEqual([1, 0, 3]);
  });
});
