import { describe, test, expect } from 'vitest';
import { gatherTargets, compareEmpiricalData, subscriptedTargets } from '../../src/engine/compareData.js';

const points = (values) => values.map((value, time) => ({ time, value }));

function model(overrides = {}) {
  return {
    name: 'Segments',
    subscriptRanges: [{ id: 'r1', name: 'Region', elements: ['East', 'West'] }],
    stocks: [{ id: 'customers', name: 'Customers', units: 'people', subscripts: ['r1'] }],
    flows: [],
    auxiliaries: [{ id: 'total', name: 'Total customers', units: 'people', equation: 'SUM(Customers)' }],
    constants: [],
    evidence: [
      { id: 'e-east', type: 'data', description: 'East', source: '', strength: 'strong', dateCaptured: '', dataPoints: points([100, 110]) },
      { id: 'e-west', type: 'data', description: 'West', source: '', strength: 'strong', dateCaptured: '', dataPoints: points([50, 55]) },
    ],
    assumptions: [],
    backingLinks: [
      { id: 'b-east', recordType: 'evidence', recordId: 'e-east', targetType: 'stock', targetId: 'customers', element: 'East' },
      { id: 'b-west', recordType: 'evidence', recordId: 'e-west', targetType: 'stock', targetId: 'customers', element: 'West' },
    ],
    ...overrides,
  };
}

const result = {
  timeAxis: [0, 1],
  timeSeries: {
    customers: [{ East: 100, West: 50 }, { East: 110, West: 55 }],
    total: [150, 165],
  },
};

describe('gatherTargets — per element', () => {
  test('two element records are two targets, not one merged variable', () => {
    const targets = gatherTargets(model());
    expect(targets).toHaveLength(2);
    expect(targets.map(t => t.label).sort()).toEqual(['Customers[East]', 'Customers[West]']);
    expect(targets.every(t => t.ambiguous === false)).toBe(true);
    expect(targets[0].points).toHaveLength(2);
  });

  test('a whole-variable record on a subscripted variable is ambiguous', () => {
    const m = model({
      backingLinks: [{ id: 'b', recordType: 'evidence', recordId: 'e-east', targetType: 'stock', targetId: 'customers' }],
    });
    const [target] = gatherTargets(m);
    expect(target.ambiguous).toBe(true);
    expect(subscriptedTargets(m).map(t => t.label)).toEqual(['Customers']);
  });

  test('an element no longer in the range is reported, not fitted', () => {
    const m = model({
      backingLinks: [{ id: 'b', recordType: 'evidence', recordId: 'e-east', targetType: 'stock', targetId: 'customers', element: 'North' }],
    });
    const [target] = gatherTargets(m);
    expect(target.elementMissing).toBe(true);
    expect(target.ambiguous).toBe(true);
    expect(target.label).toBe('Customers[North]');
  });
});

describe('compareEmpiricalData — per element', () => {
  test('scores each element against its own series', () => {
    const { comparisons, summary } = compareEmpiricalData(model(), result);
    expect(comparisons).toHaveLength(2);
    const east = comparisons.find(c => c.element === 'East');
    expect(east.label).toBe('Customers[East]');
    expect(east.rmse).toBe(0);
    const west = comparisons.find(c => c.element === 'West');
    expect(west.rmse).toBe(0);
    expect(summary.count).toBe(4);
  });

  test('a mismatch is scored on the element, not on the total', () => {
    const off = {
      ...result,
      timeSeries: { ...result.timeSeries, customers: [{ East: 100, West: 50 }, { East: 120, West: 55 }] },
    };
    const { comparisons } = compareEmpiricalData(model(), off);
    const east = comparisons.find(c => c.element === 'East');
    expect(east.rmse).toBeCloseTo(7.071, 3);
    const west = comparisons.find(c => c.element === 'West');
    expect(west.rmse).toBe(0);
  });

  test('an explicit aggregate compares the sum', () => {
    const m = model({
      evidence: [{ id: 'e-total', type: 'data', description: 'Total', source: '', strength: 'strong', dateCaptured: '', dataPoints: points([150, 165]) }],
      backingLinks: [{ id: 'b', recordType: 'evidence', recordId: 'e-total', targetType: 'stock', targetId: 'customers', aggregate: 'sum' }],
    });
    const { comparisons } = compareEmpiricalData(m, result);
    expect(comparisons).toHaveLength(1);
    expect(comparisons[0]).toMatchObject({ variableId: 'customers', element: null, aggregate: 'sum', rmse: 0 });
    expect(comparisons[0].label).toBe('SUM(Customers)');
  });

  test('an ambiguous target is skipped, not merged', () => {
    const m = model({
      backingLinks: [{ id: 'b', recordType: 'evidence', recordId: 'e-east', targetType: 'stock', targetId: 'customers' }],
    });
    expect(compareEmpiricalData(m, result).comparisons).toEqual([]);
    expect(subscriptedTargets(m)).toHaveLength(1);
  });
});
