import { describe, test, expect } from 'vitest';
import { buildStatement, differenceStatement, ruleForUnits, aggregateRuleForUnits, periodChoices } from '../../src/engine/statementTable.js';

// The financial table is the one place where the arithmetic is the feature:
// a rate summed as stored values would overstate a year by the number of steps
// in it, and a ratio averaged with a sum would be meaningless. These tests pin
// the rules, the periods and the scope.
function model(overrides = {}) {
  return {
    name: 'Statement',
    stocks: [
      { id: 's_cash', name: 'Cash', units: '£' },
      { id: 's_customers', name: 'Customers', units: 'accounts' },
    ],
    flows: [],
    auxiliaries: [
      { id: 'a_revenue', name: 'Revenue', units: '£/year' },
      { id: 'a_price', name: 'Price', units: '£/MWh' },
      { id: 'a_ratio', name: 'Ratio', units: '1' },
    ],
    constants: [],
    experimentDefaults: {
      startDate: '2026-01-01', timeUnit: 'years', stopTime: 2, dt: 1 / 12,
    },
    outputGroups: [
      { id: 'g_pnl', name: 'Profit & loss', variableIds: ['a_revenue', 'a_price'] },
      { id: 'g_bs', name: 'Balance sheet', variableIds: ['s_cash', 's_customers'] },
    ],
    ...overrides,
  };
}

// 24 monthly steps over two years, starting 1 Jan 2026.
function monthlyRun(values = {}) {
  const timeAxis = Array.from({ length: 24 }, (_, i) => i / 12);
  const series = (f) => timeAxis.map(f);
  return {
    timeAxis,
    timeSeries: {
      a_revenue: series(() => 120), // £120/year, every month
      a_price: series((t) => 100 + t), // £/MWh drifting up
      s_cash: series((t) => 1000 + t * 100),
      s_customers: series(() => 500),
      ...values,
    },
  };
}

describe('ruleForUnits', () => {
  test.each([
    ['£/year', 'integral'],
    ['£/years', 'integral'],
    ['MWh/year', 'integral'],
    ['£/accounts/years', 'integral'],
    ['£', 'end'],
    ['accounts', 'end'],
    ['years', 'end'],
    ['1', 'end'],
    ['', 'end'],
    ['£/MWh', 'mean'],
    ['£/account', 'mean'],
    ['contacts/FTE', 'mean'],
  ])('%s → %s', (units, rule) => expect(ruleForUnits(units)).toBe(rule));
});

// A daily run is the only one that lands on real calendar months: a 1/12-year
// step is 30.44 days, which can skip February — exactly why the table uses the
// dates the model produces rather than assuming 12 steps make a year.
function dailyRun(startDate = '2026-10-01', days = 800) {
  const timeAxis = Array.from({ length: days + 1 }, (_, i) => i);
  return {
    timeAxis,
    timeSeries: {
      a_revenue: timeAxis.map(() => 365),
      s_cash: timeAxis.map((t) => 1000 + t),
    },
    model: { experimentDefaults: { startDate, timeUnit: 'days', stopTime: days, dt: 1 } },
  };
}

describe('statement periods', () => {
  test('a dated model offers calendar periods, an undated one only slices', () => {
    expect(periodChoices(model())).toEqual(['year', 'quarter', 'month']);
    expect(periodChoices(model({ experimentDefaults: { timeUnit: 'unitless' } }))).toEqual(['slices']);
  });

  test('annual columns, with the partly covered first and last years marked short', () => {
    const run = dailyRun();
    const m = model({
      experimentDefaults: run.model.experimentDefaults,
      outputGroups: [{ id: 'g', name: 'All', variableIds: ['a_revenue'] }],
    });
    const statement = buildStatement(m, run, { period: 'year' });
    expect(statement.columns.map(c => c.label)).toEqual(['2026', '2027', '2028']);
    expect(statement.columns[0].short).toBe(true); // October–December
    expect(statement.columns[1].short).toBe(false); // a full year
    expect(statement.columns[2].short).toBe(true); // January–December 9th
    expect(statement.warnings.join(' ')).toMatch(/2026 covers only/);
  });

  test('quarters and months come from the same dates', () => {
    const run = dailyRun();
    const m = model({ experimentDefaults: run.model.experimentDefaults });
    const quarterly = buildStatement(m, run, { period: 'quarter' });
    expect(quarterly.columns[0].label).toBe('Q4 2026');
    expect(quarterly.columns).toHaveLength(9);
    const monthly = buildStatement(m, run, { period: 'month' });
    expect(monthly.columns).toHaveLength(27);
    expect(monthly.columns[0].label).toBe('Oct 2026');
    expect(monthly.columns.at(-1).label).toBe('Dec 2028');
  });

  test('an undated model slices the run evenly', () => {
    const undated = model({ experimentDefaults: { timeUnit: 'unitless', startTime: 0, stopTime: 10, dt: 1 } });
    const timeAxis = Array.from({ length: 11 }, (_, i) => i);
    const statement = buildStatement(undated, { timeAxis, timeSeries: { a_revenue: timeAxis.map(() => 1), s_cash: timeAxis.map((t) => t) } }, { slices: 5 });
    expect(statement.columns).toHaveLength(5);
    expect(statement.calendar).toBe(false);
  });
});

describe('statement aggregation', () => {
  test('a rate is integrated, not summed: 24 monthly values of £120/year make £240, not £2,880', () => {
    const statement = buildStatement(model(), monthlyRun(), { period: 'year' });
    const revenue = statement.rows.find(r => r.variableId === 'a_revenue');
    expect(revenue.rule).toBe('integral');
    expect(revenue.cells[0]).toBeCloseTo(120, 6);
    expect(revenue.cells[1]).toBeCloseTo(120, 6);
  });

  test('a stock takes the period-end value, and a price the period mean', () => {
    const statement = buildStatement(model(), monthlyRun(), { period: 'year' });
    const cash = statement.rows.find(r => r.variableId === 's_cash');
    expect(cash.rule).toBe('end');
    expect(cash.cells[0]).toBeCloseTo(1000 + (11 / 12) * 100, 6); // last step of 2026
    const price = statement.rows.find(r => r.variableId === 'a_price');
    expect(price.rule).toBe('mean');
    const expected = Array.from({ length: 12 }, (_, i) => 100 + i / 12).reduce((a, b) => a + b, 0) / 12;
    expect(price.cells[0]).toBeCloseTo(expected, 6);
  });

  test('a rate whose time unit differs from the model\'s is converted, not multiplied raw', () => {
    // The trap: a £/year line in a model stepped in days. Multiplying by 365
    // days would report 365× the year's revenue.
    const m = model({
      experimentDefaults: { startDate: '2026-01-01', timeUnit: 'days', stopTime: 729, dt: 1 },
      outputGroups: [{ id: 'g', name: 'All', variableIds: ['a_revenue'] }],
    });
    const timeAxis = Array.from({ length: 730 }, (_, i) => i);
    const statement = buildStatement(m, { timeAxis, timeSeries: { a_revenue: timeAxis.map(() => 365) } }, { period: 'year' });
    const row = statement.rows.find(r => r.variableId === 'a_revenue');
    expect(row.rule).toBe('integral');
    expect(row.factor).toBeCloseTo(1 / 365.2425, 6);
    // A 365-day year of a £365/year rate is about £365 (the engine's year is
    // 365.2425 days) — not £133,225, which is what an unconverted sum gives.
    expect(row.cells[0]).toBeGreaterThan(364);
    expect(row.cells[0]).toBeLessThan(366);
  });

  test('a variable the run did not record is a warning, not a blank row of zeroes', () => {
    const m = model({ outputGroups: [{ id: 'g', name: 'All', variableIds: ['a_revenue', 's_cash'] }] });
    const run = monthlyRun();
    delete run.timeSeries.s_cash;
    const statement = buildStatement(m, run, { period: 'year' });
    expect(statement.rows.some(r => r.variableId === 's_cash')).toBe(false);
    expect(statement.warnings.join(' ')).toMatch(/Cash was not recorded/);
  });
});

describe('statement sections and scope', () => {
  test('rows follow section order, with a heading row per section', () => {
    const statement = buildStatement(model(), monthlyRun(), { period: 'year' });
    expect(statement.rows.map(r => (r.kind === 'section' ? `# ${r.name}` : r.label))).toEqual([
      '# Profit & loss', 'Revenue', 'Price',
      '# Balance sheet', 'Cash', 'Customers',
    ]);
    expect(statement.sections.map(s => s.name)).toEqual(['Profit & loss', 'Balance sheet', 'Other']);
  });

  test('the scope picks which sections the table shows, without touching the model', () => {
    const statement = buildStatement(model(), monthlyRun(), { period: 'year', sectionIds: ['g_pnl'] });
    expect(statement.rows.every(r => r.kind === 'section' ? r.id === 'g_pnl' : true)).toBe(true);
    expect(statement.rows.map(r => r.label)).not.toContain('Cash');
    // Every section is still offered, so the ticks can be changed back.
    expect(statement.sections).toHaveLength(3);
  });

  test('a subscripted variable becomes one row per element', () => {
    const m = model({
      stocks: [],
      auxiliaries: [
        { id: 'a_seg', name: 'Revenue', units: '£/year', subscripts: ['seg'] },
      ],
      subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['East', 'West'] }],
      outputGroups: [{ id: 'g', name: 'Segments', variableIds: ['a_seg'] }],
    });
    const run = {
      timeAxis: [0, 1, 2],
      timeSeries: { a_seg: [{ East: 10, West: 20 }, { East: 10, West: 20 }, { East: 10, West: 20 }] },
    };
    const statement = buildStatement(m, run, { period: 'slices', slices: 1 });
    expect(statement.rows.filter(r => r.kind === 'line').map(r => r.label)).toEqual(['Revenue[East]', 'Revenue[West]']);
  });

  test('a segment scope keeps that element and any whole-variable line', () => {
    const statement = buildStatement(segmentedModel(), segmentedRun(), { period: 'slices', slices: 1, element: 'East' });
    const lines = statement.rows.filter(r => r.kind === 'line');
    expect(lines.map(r => r.label)).toEqual(['Population[East]', 'Price[East]', 'Share[East]', 'Total']);
    expect(lines.find(r => r.label === 'Population[East]').cells[0]).toBe(14);
    expect(lines.find(r => r.label === 'Price[East]').cells[0]).toBeCloseTo(3, 6);
    expect(lines.find(r => r.label === 'Share[East]').cells[0]).toBeCloseTo(0.2, 6);
    expect(lines.find(r => r.label === 'Total').cells[0]).toBe(300);
  });

  test('an aggregate row combines the elements: levels and rates summed, per-unit lines averaged', () => {
    const statement = buildStatement(segmentedModel(), segmentedRun(), { period: 'slices', slices: 1, aggregate: true });
    const lines = statement.rows.filter(r => r.kind === 'line');
    expect(lines.map(r => r.label)).toEqual([
      'Population (all segments)', 'Price (all segments)', 'Share (all segments)', 'Total',
    ]);
    expect(lines[0].aggregate).toBe(true);
    // Population is a level: end of period, summed across segments.
    expect(lines[0].cells[0]).toBe(42);
    // Price is £/person: a mean across segments, then the period mean.
    expect(lines[1].cells[0]).toBeCloseTo(4, 6);
    // A dimensionless ratio is averaged across segments; the temporal rule
    // still reads it at period end.
    expect(lines[2].cells[0]).toBeCloseTo(0.5, 6);
    // A whole-variable line is not combined with anything.
    expect(lines[3].cells[0]).toBe(300);
  });
});

describe('aggregateRuleForUnits', () => {
  test.each([
    ['people', 'sum'],
    ['accounts', 'sum'],
    ['£', 'sum'],
    ['£/year', 'sum'],
    ['people/year', 'sum'],
    ['£/accounts/years', 'sum'],
    ['widgets', 'sum'],
    ['£/person', 'mean'],
    ['£/MWh', 'mean'],
    ['people/person', 'mean'],
    ['1', 'mean'],
    ['dmnl', 'mean'],
    ['%', 'mean'],
    ['ratio', 'mean'],
    ['years', 'mean'],
    ['', 'sum'],
  ])('%s → %s', (units, rule) => expect(aggregateRuleForUnits(units)).toBe(rule));
});

// A segmented model and run for the scope tests above: a level in people, a
// per-person price, a dimensionless share, and a whole-variable total.
function segmentedModel() {
  return model({
    stocks: [],
    auxiliaries: [
      { id: 'a_pop', name: 'Population', units: 'people', subscripts: ['seg'] },
      { id: 'a_price', name: 'Price', units: '£/person', subscripts: ['seg'] },
      { id: 'a_ratio', name: 'Share', units: '1', subscripts: ['seg'] },
      { id: 'a_total', name: 'Total', units: 'people' },
    ],
    subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['East', 'West'] }],
    outputGroups: [{ id: 'g', name: 'Segments', variableIds: ['a_pop', 'a_price', 'a_ratio', 'a_total'] }],
    experimentDefaults: { stopTime: 2, dt: 1 },
  });
}

function segmentedRun() {
  return {
    timeAxis: [0, 1, 2],
    timeSeries: {
      a_pop: [{ East: 10, West: 20 }, { East: 12, West: 24 }, { East: 14, West: 28 }],
      a_price: [{ East: 2, West: 4 }, { East: 3, West: 5 }, { East: 4, West: 6 }],
      a_ratio: [{ East: 0.2, West: 0.4 }, { East: 0.2, West: 0.6 }, { East: 0.2, West: 0.8 }],
      a_total: [100, 200, 300],
    },
  };
}

// Comparison: the chosen run minus this run, cell by cell. The tests pin the
// arithmetic, the row identity (variable + element) and the honest blank where
// the two runs have no counterpart.
describe('statement difference', () => {
  const doubled = () => monthlyRun({ a_revenue: Array(24).fill(240) });

  test('subtracts per cell, matched by variable and period', () => {
    const base = buildStatement(model(), monthlyRun(), { period: 'year' });
    const other = buildStatement(model(), doubled(), { period: 'year' });
    const diff = differenceStatement(base, other);
    const revenue = diff.rows.find(r => r.variableId === 'a_revenue');
    expect(revenue.cells[0]).toBeCloseTo(120, 6);
    expect(revenue.cells[1]).toBeCloseTo(120, 6);
    // Unchanged lines are a real zero, not a blank.
    expect(diff.rows.find(r => r.variableId === 's_cash').cells[0]).toBe(0);
  });

  test('a period the baseline does not have is blank, and said so', () => {
    const base = buildStatement(model(), monthlyRun(), { period: 'year' });
    const other = buildStatement(model(), monthlyRun(), { period: 'quarter' });
    const diff = differenceStatement(base, other);
    expect(diff.columns.map(c => c.label)).toEqual(['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026', 'Q1 2027', 'Q2 2027', 'Q3 2027', 'Q4 2027']);
    expect(diff.rows.find(r => r.variableId === 'a_revenue').cells.every(c => c === null)).toBe(true);
    expect(diff.warnings.join(' ')).toMatch(/different periods/);
  });

  test('a line the baseline did not record is blank rather than zero', () => {
    const base = buildStatement(model({
      outputGroups: [{ id: 'g', name: 'All', variableIds: ['a_revenue'] }],
      experimentDefaults: { startDate: '2026-01-01', timeUnit: 'years', stopTime: 2, dt: 1 / 12, outputVariables: ['a_revenue'] },
    }), monthlyRun(), { period: 'year' });
    const other = buildStatement(model(), monthlyRun(), { period: 'year' });
    const diff = differenceStatement(base, other);
    expect(diff.rows.find(r => r.variableId === 's_cash').cells.every(c => c === null)).toBe(true);
  });
});
