import { describe, test, expect } from 'vitest';
import { parseEquation, findSubscriptIndexSpans } from '../../src/engine/equations.js';
import { validateModel } from '../../src/engine/validator.js';
import { buildModel } from '../../src/engine/index.js';
import { flattenSubscriptedModel } from '../../src/engine/subscriptFlatten.js';

// SUM(x[Region!]) reduces one dimension and leaves the others live in the
// owner's element. A Product-only equation gets both regions for each
// product; a Region-only equation gets both products for each region.
function model(overrides = {}) {
  return {
    name: 'Partial aggregation',
    description: '',
    subscriptRanges: [
      { id: 'r1', name: 'Region', elements: ['East', 'West'] },
      { id: 'r2', name: 'Product', elements: ['A', 'B'] },
    ],
    stocks: [], flows: [],
    auxiliaries: [
      { id: 'p', name: 'by_product', units: '£', equation: 'SUM(price[Region!])', subscripts: ['r2'] },
      { id: 'r', name: 'by_region', units: '£', equation: 'SUM(price[Product!])', subscripts: ['r1'] },
      { id: 'g', name: 'grand', units: '£', equation: 'SUM(price)' },
    ],
    constants: [
      { id: 'c', name: 'price', units: '£', value: { 'East|A': 1, 'East|B': 2, 'West|A': 3, 'West|B': 4 }, subscripts: ['r1', 'r2'] },
    ],
    tableFunctions: [], causalLinks: [], subModels: [], referenceModes: [], evidence: [], assumptions: [], backingLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { startTime: 0, stopTime: 1, dt: 0.5, savePer: 0.5, integrationMethod: 'euler', outputVariables: ['p', 'r', 'g'] },
    ...overrides,
  };
}

describe('partial aggregation — syntax', () => {
  test('parses a marked index', () => {
    const p = parseEquation('SUM(price[Region!])', new Set(['price', 'SUM']));
    expect(p.ok).toBe(true);
    expect(p.ast.args[0]).toMatchObject({ type: 'IndexedVar', name: 'price', indices: ['Region'], marked: [true] });
  });

  test('rejects a marked index outside an aggregation', () => {
    const m = model({
      auxiliaries: [{ id: 'a', name: 'a', units: '£', equation: 'price[Region!] + 1' }],
    });
    expect(validateModel(m).errors.some(e => /can only be used inside SUM/.test(e))).toBe(true);
  });

  test('rejects an unmarked dimension in a partial reduction', () => {
    const m = model({
      auxiliaries: [{ id: 'p', name: 'by_product', units: '£', equation: 'SUM(price[Region])', subscripts: ['r2'] }],
    });
    expect(validateModel(m).errors.some(e => /mark the dimension/.test(e))).toBe(true);
  });

  test('rejects a partial reduction whose live dimensions do not match the owner', () => {
    const m = model({
      auxiliaries: [{ id: 'bad', name: 'bad', units: '£', equation: 'SUM(price[Region!])' }],
    });
    expect(validateModel(m).errors.some(e => /must be on a variable subscripted by exactly Product/.test(e))).toBe(true);
  });
});

describe('partial aggregation — values', () => {
  test('sums one dimension, leaving the other live', () => {
    const m = model();
    expect(validateModel(m).errors).toEqual([]);
    const result = buildModel(m).run();
    expect(result.timeSeries.p[0]).toEqual({ A: 4, B: 6 });
    expect(result.timeSeries.r[0]).toEqual({ East: 3, West: 7 });
    expect(result.timeSeries.g[0]).toBe(10);
  });

  test('MEAN, VMAX and VMIN reduce the marked dimension too', () => {
    const m = model({
      auxiliaries: [
        { id: 'p', name: 'by_product', units: '£', equation: 'MEAN(price[Region!])', subscripts: ['r2'] },
        { id: 'r', name: 'by_region', units: '£', equation: 'VMAX(price[Product!])', subscripts: ['r1'] },
        { id: 'g', name: 'grand', units: '£', equation: 'VMIN(price)' },
      ],
    });
    const result = buildModel(m).run();
    expect(result.timeSeries.p[0]).toEqual({ A: 2, B: 3 });
    expect(result.timeSeries.r[0]).toEqual({ East: 2, West: 4 });
    expect(result.timeSeries.g[0]).toBe(1);
  });

  test('a 3-D target reduces one dimension and keeps two live', () => {
    const m = {
      name: '3D',
      description: '',
      subscriptRanges: [
        { id: 'r', name: 'Region', elements: ['East', 'West'] },
        { id: 'p', name: 'Product', elements: ['A', 'B'] },
        { id: 'y', name: 'Year', elements: ['2026', '2027'] },
      ],
      stocks: [], flows: [],
      auxiliaries: [{ id: 'a', name: 'by_product_year', units: '£', equation: 'SUM(price[Region!])', subscripts: ['p', 'y'] }],
      constants: [{
        id: 'c', name: 'price', units: '£',
        value: {
          'East|A|2026': 1, 'East|A|2027': 2, 'East|B|2026': 3, 'East|B|2027': 4,
          'West|A|2026': 10, 'West|A|2027': 20, 'West|B|2026': 30, 'West|B|2027': 40,
        },
        subscripts: ['r', 'p', 'y'],
      }],
      tableFunctions: [], causalLinks: [], subModels: [], referenceModes: [], evidence: [], assumptions: [], backingLinks: [], goals: [],
      graph: { nodes: {}, edges: [] },
      experimentDefaults: { startTime: 0, stopTime: 1, dt: 0.5, savePer: 0.5, integrationMethod: 'euler', outputVariables: ['a'] },
    };
    const result = buildModel(m).run();
    expect(result.timeSeries.a[0]).toEqual({ 'A|2026': 11, 'A|2027': 22, 'B|2026': 33, 'B|2027': 44 });
  });

  test('a marked dimension is not treated as an element for renames', () => {
    const spans = findSubscriptIndexSpans('SUM(price[Region!]) + x[East]');
    expect(spans.map(s => s.value)).toEqual(['East']);
  });
});

describe('partial aggregation — element model', () => {
  test('flatten writes the marked reduction out per live element', () => {
    const flat = flattenSubscriptedModel(model());
    expect(flat.unsupported).toBeUndefined();
    const byName = Object.fromEntries((flat.model.auxiliaries || []).map(a => [a.name, a.equation]));
    expect(byName['by_product[A]']).toBe('("price[East, A]" + "price[West, A]")');
    expect(byName['by_product[B]']).toBe('("price[East, B]" + "price[West, B]")');
  });
});
