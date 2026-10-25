import { describe, test, expect } from 'vitest';
import { checkModelTests, testSummary } from '../../src/engine/modelTests.js';

const model = {
  name: 'Segments',
  stocks: [
    { id: 'total', name: 'Total customers', units: 'people' },
    { id: 'customers', name: 'Customers', units: 'people', subscripts: ['r1'] },
    { id: 'cash', name: 'Cash', units: '£', nonNegative: true },
  ],
  flows: [],
  auxiliaries: [],
  constants: [],
  subscriptRanges: [{ id: 'r1', name: 'Region', elements: ['East', 'West'] }],
};

const result = {
  timeAxis: [0, 1, 2],
  timeSeries: {
    total: [150, 160, 170],
    customers: [
      { East: 100, West: 50 },
      { East: 105, West: 55 },
      { East: 110, West: 60 },
    ],
    cash: [10, 20, 30],
  },
  warnings: [],
};

const balance = (over = {}) => ({
  id: 'c1',
  kind: 'balance',
  label: 'Total equals segments',
  left: { variableId: 'total' },
  right: { sumOf: 'customers' },
  tolerance: 0.1,
  toleranceMode: 'percent',
  at: 'every',
  ...over,
});

describe('checkBalanceTest — total equals sum of segments', () => {
  test('passes when every step agrees', () => {
    const [o] = checkModelTests({ ...model, tests: [balance()] }, result);
    expect(o.kind).toBe('balance');
    expect(o.evaluated).toBe(true);
    expect(o.passed).toBe(true);
    expect(o.leftLabel).toBe('Total customers');
    expect(o.rightLabel).toBe('SUM(Customers)');
  });

  test('fails with the worst gap and its time', () => {
    const off = { ...result, timeSeries: { ...result.timeSeries, total: [150, 160, 172] } };
    const [o] = checkModelTests({ ...model, tests: [balance({ tolerance: 0.5, toleranceMode: 'absolute' })] }, off);
    expect(o.passed).toBe(false);
    expect(o.deviation).toBe(2);
    expect(o.time).toBe(2);
    expect(o.reason).toBe('balance');
  });

  test('a percentage tolerance is of the larger side', () => {
    const off = { ...result, timeSeries: { ...result.timeSeries, total: [150, 160, 171] } };
    const [tight] = checkModelTests({ ...model, tests: [balance({ tolerance: 0.1, toleranceMode: 'percent' })] }, off);
    expect(tight.passed).toBe(false);
    const [loose] = checkModelTests({ ...model, tests: [balance({ tolerance: 1, toleranceMode: 'percent' })] }, off);
    expect(loose.passed).toBe(true);
  });

  test('at: end checks only the last step', () => {
    const off = { ...result, timeSeries: { ...result.timeSeries, total: [999, 999, 170] } };
    const [o] = checkModelTests({ ...model, tests: [balance({ at: 'end', tolerance: 0.5, toleranceMode: 'absolute' })] }, off);
    expect(o.passed).toBe(true);
    expect(o.metric).toBe('balance at end');
  });

  test('a missing variable is not evaluated, with a reason', () => {
    const [o] = checkModelTests({ ...model, tests: [balance({ right: { sumOf: 'gone' } })] }, result);
    expect(o.evaluated).toBe(false);
    expect(o.reason).toBe('missing-variable');
  });

  test('a subscripted side without an element says so', () => {
    const [o] = checkModelTests({ ...model, tests: [balance({ right: { variableId: 'customers' } })] }, result);
    expect(o.evaluated).toBe(false);
    expect(o.reason).toBe('needs-element');
  });

  test('a row missing a known element is non-finite, not silently summed', () => {
    const broken = { ...result, timeSeries: { ...result.timeSeries, customers: [{ East: 100 }, { East: 105, West: 55 }, { East: 110, West: 60 }] } };
    const [o] = checkModelTests({ ...model, tests: [balance()] }, broken);
    expect(o.evaluated).toBe(true);
    expect(o.passed).toBe(false);
    expect(o.reason).toBe('non-finite');
  });
});

describe('checkStockBalanceTest — no clamp', () => {
  const stockTest = { id: 's1', kind: 'stock_balance', variableId: 'cash' };

  test('passes when the run did not clamp the stock', () => {
    const [o] = checkModelTests({ ...model, tests: [stockTest] }, result);
    expect(o.kind).toBe('stock_balance');
    expect(o.evaluated).toBe(true);
    expect(o.passed).toBe(true);
    expect(o.reason).toBeNull();
  });

  test('fails when the run reported a clamp, naming the warning', () => {
    const clamped = {
      ...result,
      warnings: ["Stock 'Cash': outflows were limited to what the stock could supply (non-negative, conservation-safe)."],
    };
    const [o] = checkModelTests({ ...model, tests: [stockTest] }, clamped);
    expect(o.passed).toBe(false);
    expect(o.reason).toBe('clamp');
    expect(o.warning).toContain("Stock 'Cash'");
  });

  test('an element check matches that element’s warning', () => {
    const warned = {
      ...result,
      warnings: ["Stock 'Customers[East]': outflows were limited to what the stock could supply (non-negative, conservation-safe)."],
    };
    const [east] = checkModelTests({ ...model, tests: [{ ...stockTest, variableId: 'customers', element: 'East' }] }, warned);
    expect(east.passed).toBe(false);
    const [west] = checkModelTests({ ...model, tests: [{ ...stockTest, variableId: 'customers', element: 'West' }] }, warned);
    expect(west.passed).toBe(true);
  });
});

describe('the suite counts conservation checks like any other verdict', () => {
  test('summary includes balance and stock checks', () => {
    const tests = [balance(), { id: 's1', kind: 'stock_balance', variableId: 'cash' }];
    const outcomes = checkModelTests({ ...model, tests }, result);
    expect(testSummary(outcomes)).toEqual({ passed: 2, failed: 0, unevaluated: 0, total: 2 });
  });
});
