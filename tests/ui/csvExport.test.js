import { describe, test, expect } from 'vitest';
import { buildResultsCsv, buildDefinitionsCsv, buildStatementCsv, expandOutputColumns, columnHeaderLabel } from '../../src/reports/csvExport.js';
import { ALL_SEGMENTS } from '../../src/engine/segments.js';

function model() {
  return {
    stocks: [{ id: 's1', name: 'Inventory' }],
    flows: [{ id: 'f1', name: 'Shipment Rate' }],
    auxiliaries: [], constants: [],
  };
}

function result() {
  return {
    timeAxis: [0, 1, 2],
    timeSeries: { s1: [10, 12, 14], f1: [2, 2, 2] },
  };
}

describe('buildResultsCsv', () => {
  test('header row uses variable names, not ids', () => {
    const csv = buildResultsCsv(result(), model());
    const [header] = csv.split('\n');
    expect(header).toBe('time,Inventory,Shipment Rate');
  });  test('one data row per time step, in order', () => {
    const csv = buildResultsCsv(result(), model());
    const lines = csv.split('\n');
    expect(lines).toHaveLength(4); // header + 3 rows
    expect(lines[1]).toBe('0,10,2');
    expect(lines[3]).toBe('2,14,2');
  });

  test('quotes a variable name containing a comma', () => {
    const m = { stocks: [{ id: 's1', name: 'A, B' }], flows: [], auxiliaries: [], constants: [] };
    const r = { timeAxis: [0], timeSeries: { s1: [1] } };
    const csv = buildResultsCsv(r, m);
    expect(csv.split('\n')[0]).toBe('time,"A, B"');
  });

  test('returns empty string for a result with no time axis', () => {
    expect(buildResultsCsv(null, model())).toBe('');
    expect(buildResultsCsv({}, model())).toBe('');
  });

  test('header includes time unit suffix when provided', () => {
    const csv = buildResultsCsv(result(), model(), 'years');
    const [header] = csv.split('\n');
    expect(header).toBe('time (years),Inventory,Shipment Rate');
  });

  test('header omits time unit suffix when absent or unitless', () => {
    expect(buildResultsCsv(result(), model()).split('\n')[0]).toBe('time,Inventory,Shipment Rate');
    expect(buildResultsCsv(result(), model(), 'unitless').split('\n')[0]).toBe('time,Inventory,Shipment Rate');
  });

  // Same "Name (unit)" column-header convention as ResultsMetricCards'
  // card title and ResultsPerVariableGrid's chart title, so a results
  // table, its CSV export, and every other results surface agree on how
  // to present a variable's dimension.
  test('a variable column header includes its units when present, matching ResultsMetricCards\' convention', () => {
    const m = { stocks: [{ id: 's1', name: 'Inventory', units: 'units' }], flows: [{ id: 'f1', name: 'Shipment Rate', units: 'units/week' }], auxiliaries: [], constants: [] };
    const csv = buildResultsCsv(result(), m);
    expect(csv.split('\n')[0]).toBe('time,Inventory (units),Shipment Rate (units/week)');
  });

  test('a variable with no units falls back to the bare name, no trailing " ()"', () => {
    const csv = buildResultsCsv(result(), model());
    expect(csv.split('\n')[0]).toBe('time,Inventory,Shipment Rate');
  });

  test('expandOutputColumns carries each column\'s unit for callers (e.g. ResultsTable) to read directly', () => {
    const m = { stocks: [{ id: 's1', name: 'Inventory', units: 'units' }], flows: [{ id: 'f1', name: 'Shipment Rate' }], auxiliaries: [], constants: [] };
    const columns = expandOutputColumns(result(), m);
    expect(columns.find(c => c.id === 's1').unit).toBe('units');
    expect(columns.find(c => c.id === 'f1').unit).toBeUndefined();
  });

  // User report: the Results table was blank for subscripted variables —
  // only the legacy singular `subscript` was read, so a `subscripts: []`
  // variable came out as one scalar column over { element: value } objects.
  test('expandOutputColumns splits a `subscripts` (array) variable into one column per element', () => {
    const m = {
      stocks: [{ id: 's1', name: 'reserves', units: 'Mb', subscripts: ['region'] }],
      flows: [], auxiliaries: [], constants: [],
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['NA', 'EU'] }],
    };
    const r = { timeAxis: [0, 1], timeSeries: { s1: [{ NA: 1, EU: 2 }, { NA: 3, EU: 4 }] } };
    const columns = expandOutputColumns(r, m);
    expect(columns.map(c => [c.element, c.label])).toEqual([['NA', 'reserves[NA]'], ['EU', 'reserves[EU]']]);
    expect(buildResultsCsv(r, m).split('\n').slice(0, 3)).toEqual(['time,reserves[NA] (Mb),reserves[EU] (Mb)', '0,1,2', '1,3,4']);
  });

  test('expandOutputColumns handles the legacy singular `subscript` and two-dimensional variables', () => {
    const m = {
      stocks: [{ id: 's1', name: 'a', subscript: 'r' }],
      flows: [{ id: 'f1', name: 'b', subscripts: ['r', 'p'] }],
      auxiliaries: [], constants: [],
      subscriptRanges: [{ id: 'r', elements: ['x', 'y'] }, { id: 'p', elements: ['oil', 'gas'] }],
    };
    const r = { timeAxis: [0], timeSeries: { s1: [{ x: 1, y: 2 }], f1: [{ 'x|oil': 1, 'x|gas': 2, 'y|oil': 3, 'y|gas': 4 }] } };
    expect(expandOutputColumns(r, m).map(c => c.label)).toEqual(['a[x]', 'a[y]', 'b[x, oil]', 'b[x, gas]', 'b[y, oil]', 'b[y, gas]']);
  });

  test('columnHeaderLabel: "Label (unit)" when present, bare label otherwise', () => {
    expect(columnHeaderLabel({ label: 'Inventory', unit: 'units' })).toBe('Inventory (units)');
    expect(columnHeaderLabel({ label: 'Shipment Rate', unit: undefined })).toBe('Shipment Rate');
    expect(columnHeaderLabel({ label: 'Shipment Rate', unit: null })).toBe('Shipment Rate');
  });

  // comparisons (4th, optional param): the same [{id, label, chartData}]
  // shape ResultsTable.jsx's own on-screen comparisonsByTime join reads —
  // user report: "if I compare 2 runs can I export the data for both of
  // them" — the on-screen table already showed comparison columns; this
  // export previously silently dropped them.
  describe('comparisons (comparison-run columns)', () => {
    function comparison(id, label, values) {
      return { id, label, chartData: [0, 1, 2].map((time, i) => ({ time, s1: values[i], f1: 2 })) };
    }

    test('with no comparisons, output is byte-identical to the 3-arg legacy call', () => {
      expect(buildResultsCsv(result(), model(), undefined, [])).toBe(buildResultsCsv(result(), model()));
    });

    test('one comparison adds one extra column per base column, immediately after it, labeled "<var> (<run label>)"', () => {
      const csv = buildResultsCsv(result(), model(), undefined, [comparison('r1', 'Baseline', [9, 11, 13])]);
      const lines = csv.split('\n');
      expect(lines[0]).toBe('time,Inventory,Inventory (Baseline),Shipment Rate,Shipment Rate (Baseline)');
      expect(lines[1]).toBe('0,10,9,2,2');
      expect(lines[3]).toBe('2,14,13,2,2');
    });

    test('two comparisons each get their own column set, in comparisons array order', () => {
      const csv = buildResultsCsv(result(), model(), undefined, [
        comparison('r1', 'Run A', [9, 11, 13]),
        comparison('r2', 'Run B', [8, 10, 12]),
      ]);
      const lines = csv.split('\n');
      expect(lines[0]).toBe('time,Inventory,Inventory (Run A),Inventory (Run B),Shipment Rate,Shipment Rate (Run A),Shipment Rate (Run B)');
      expect(lines[1]).toBe('0,10,9,8,2,2,2');
    });

    // A comparison run with a different time axis (3D — different SAVEPER)
    // must join by time VALUE, not row index, same guarantee
    // mergeComparisonData's own tests already assert for the on-screen path.
    test('a comparison row with no matching timestamp yields blank cells, not a crash or misaligned row', () => {
      const sparseComparison = { id: 'r1', label: 'Sparse', chartData: [{ time: 0, s1: 5, f1: 1 }] }; // no rows at t=1,2
      const csv = buildResultsCsv(result(), model(), undefined, [sparseComparison]);
      const lines = csv.split('\n');
      expect(lines[1]).toBe('0,10,5,2,1');
      expect(lines[2]).toBe('1,12,,2,'); // t=1: no match, blank comparison cells
      expect(lines[3]).toBe('2,14,,2,');
    });

    test('exported comparison values are full precision, not rounded like the on-screen table', () => {
      const csv = buildResultsCsv(result(), model(), undefined, [comparison('r1', 'Precise', [9.123456, 11, 13])]);
      expect(csv.split('\n')[1]).toBe('0,10,9.123456,2,2');
    });
  });

  describe('calendar mode (date column)', () => {
    test('adds a date column, correctly formatted, when startDate and a calendar time unit are both set', () => {
      const m = { ...model(), experimentDefaults: { startDate: '2026-01-01', timeUnit: 'days' } };
      const csv = buildResultsCsv(result(), m);
      const lines = csv.split('\n');
      expect(lines[0]).toBe('time,date,Inventory,Shipment Rate');
      expect(lines[1]).toBe('0,2026-01-01,10,2');
      expect(lines[3]).toBe('2,2026-01-03,14,2');
    });

    // Regression: a Start Date can be set while the model's Time unit is
    // left at its default, 'unitless' — before the fix, isCalendarModeEnabled
    // only checked startDate, so this combination was treated as calendar
    // mode and buildResultsCsv threw calling .format() on the null
    // dateForTime() returns for a non-calendar time unit. Now it degrades
    // to the plain (no date column) export instead of crashing.
    test("does not crash and omits the date column when startDate is set but Time unit is 'unitless'", () => {
      const m = { ...model(), experimentDefaults: { startDate: '2026-01-01', timeUnit: 'unitless' } };
      expect(() => buildResultsCsv(result(), m)).not.toThrow();
      const lines = buildResultsCsv(result(), m).split('\n');
      expect(lines[0]).toBe('time,Inventory,Shipment Rate');
    });

    test('does not crash and omits the date column when startDate is set but Time unit is missing entirely', () => {
      const m = { ...model(), experimentDefaults: { startDate: '2026-01-01' } };
      expect(() => buildResultsCsv(result(), m)).not.toThrow();
      const lines = buildResultsCsv(result(), m).split('\n');
      expect(lines[0]).toBe('time,Inventory,Shipment Rate');
    });
  });
});

// Row shape mirrors TableTab.jsx's buildRows() output — see that file's
// own comment for how dependents/influences/inflows/outflows are derived;
// buildDefinitionsCsv only formats whatever row array it's handed.
function stockRow(overrides = {}) {
  return {
    name: 'Inventory', typeLabel: 'Amount', formulaText: '100',
    inflows: ['Shipment Rate'], outflows: ['Sale Rate'],
    influences: ['Sale Rate'], dependents: [],
    units: 'units', description: 'Stock on hand', min: undefined, max: undefined,
    ...overrides,
  };
}

describe('buildDefinitionsCsv', () => {
  test('header row lists all eleven columns in order', () => {
    const csv = buildDefinitionsCsv([]);
    expect(csv.split('\n')[0]).toBe(
      'Name,Type,Formula / Initial,Inflows,Outflows,Influences (Outputs),Dependents (Inputs),Units,Description,Min,Max',
    );
  });

  test('empty rows array produces just the header line', () => {
    expect(buildDefinitionsCsv([])).toBe(
      'Name,Type,Formula / Initial,Inflows,Outflows,Influences (Outputs),Dependents (Inputs),Units,Description,Min,Max',
    );
  });

  test('a row round-trips with inflows/outflows/dependents/influences joined and columns in order', () => {
    const csv = buildDefinitionsCsv([stockRow({
      dependents: ['Capacity', 'Rate'],
    })]);
    const [, row] = csv.split('\n');
    expect(row).toBe('Inventory,Amount,100,Shipment Rate,Sale Rate,Sale Rate,"Capacity, Rate",units,Stock on hand,,');
  });

  test('a constant with min/max set produces non-blank Min/Max cells', () => {
    const csv = buildDefinitionsCsv([stockRow({
      name: 'Cap', typeLabel: 'Fixed value', formulaText: '200',
      inflows: [], outflows: [], influences: [], min: 0, max: 500,
    })]);
    const [, row] = csv.split('\n');
    expect(row).toBe('Cap,Fixed value,200,,,,,units,Stock on hand,0,500');
  });

  test('a stock/flow/auxiliary row (no min/max fields at all) produces blank Min/Max cells', () => {
    const csv = buildDefinitionsCsv([stockRow()]); // min/max left undefined
    const [, row] = csv.split('\n');
    expect(row.endsWith(',,')).toBe(true); // trailing Min,Max both blank
  });

  test('quotes a name containing a comma', () => {
    const csv = buildDefinitionsCsv([stockRow({ name: 'A, B', inflows: [], outflows: [], influences: [], dependents: [] })]);
    const [, row] = csv.split('\n');
    expect(row.startsWith('"A, B",')).toBe(true);
  });
});

// The modeller's output sections (engine/outputGroups.js): the CSV keeps its
// time-rows shape, so the grouping lives in the header — columns are ordered
// by section and each header carries its section name. A model with no
// authored sections is byte-identical to before (the tests above).
describe('buildResultsCsv — output sections', () => {
  const sectioned = () => ({
    stocks: [{ id: 's1', name: 'Cash', units: '£' }, { id: 's2', name: 'Debt', units: '£' }],
    flows: [],
    auxiliaries: [{ id: 'a1', name: 'Margin', units: '£/yr' }],
    constants: [],
    experimentDefaults: { outputVariables: ['s1', 's2', 'a1'] },
    outputGroups: [
      { id: 'g1', name: 'Cash & funding', variableIds: ['s2', 's1'] },
      { id: 'g2', name: 'Margin', variableIds: ['a1'] },
    ],
  });
  const sectionedRun = () => ({ timeAxis: [0, 1], timeSeries: { a1: [1, 2], s1: [3, 4], s2: [5, 6] } });

  test('columns follow section order, each header naming its section', () => {
    const [header] = buildResultsCsv(sectionedRun(), sectioned()).split('\n');
    expect(header).toBe('time,Cash & funding — Debt (£),Cash & funding — Cash (£),Margin — Margin (£/yr)');
  });

  test('the values follow the same reordering, so a column and its header never disagree', () => {
    const [, row] = buildResultsCsv(sectionedRun(), sectioned()).split('\n');
    // Recorded order was a1, s1, s2; section order is s2, s1, a1.
    expect(row).toBe('0,5,3,1');
  });
});

// The financial table's spreadsheet export: lines down, periods across, raw
// numbers (a formatted "£251m" cannot be summed in Excel), units and the
// aggregation rule in their own columns so the file explains itself.
describe('buildStatementCsv', () => {
  const statement = () => ({
    columns: [{ label: '2026' }, { label: '2027' }],
    rows: [
      { kind: 'section', name: 'Profit & loss' },
      { kind: 'line', label: 'Revenue', units: '£/year', rule: 'integral', cells: [251000000, 219930000] },
      { kind: 'line', label: 'Price', units: '£/MWh', rule: 'mean', cells: [151.25, 112] },
      { kind: 'line', label: 'Cash', units: '£', rule: 'end', cells: [31120000, null] },
    ],
  });

  test('header, section rows, and one row per line in table order', () => {
    const lines = buildStatementCsv(statement()).split('\n');
    expect(lines[0]).toBe('Line,Units,Rule,2026,2027');
    expect(lines[1]).toBe('Profit & loss,,,,');
    expect(lines[2]).toBe('Revenue,£/year,sum,251000000,219930000');
  });

  test('raw numbers, not the screen\'s formatting', () => {
    const lines = buildStatementCsv(statement()).split('\n');
    expect(lines[3]).toBe('Price,£/MWh,mean,151.25,112');
    expect(lines[2]).not.toMatch(/£251m/);
  });

  test('a missing value is an empty cell, not "NaN" or a dash', () => {
    expect(buildStatementCsv(statement()).split('\n')[4]).toBe('Cash,£,end,31120000,');
  });

  test('nothing to export is an empty string, not a header with no rows', () => {
    expect(buildStatementCsv({ columns: [], rows: [] })).toBe('');
    expect(buildStatementCsv(null)).toBe('');
  });

  test('a label containing a comma is quoted, so the columns stay aligned', () => {
    const s = { columns: [{ label: '2026' }], rows: [{ kind: 'line', label: 'Cash, net', units: '£', rule: 'end', cells: [1] }] };
    expect(buildStatementCsv(s).split('\n')[1]).toBe('"Cash, net",£,end,1');
  });
});

// The Run/Results segment scope reaches the export too: one element's
// columns, or one combined column per subscripted variable.
describe('segment scope in the results export', () => {
  const segmentedModel = () => ({
    stocks: [{ id: 's_pop', name: 'Population', subscripts: ['seg'] }],
    flows: [], auxiliaries: [], constants: [],
    subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['East', 'West'] }],
  });
  const segmentedResult = () => ({
    timeAxis: [0, 1],
    timeSeries: { s_pop: [{ East: 10, West: 20 }, { East: 14, West: 28 }] },
  });

  test('one element keeps that element column only', () => {
    const columns = expandOutputColumns(segmentedResult(), segmentedModel(), { element: 'East' });
    expect(columns.map(c => c.label)).toEqual(['Population[East]']);
  });

  test('aggregate makes one combined column, and the CSV sums its values', () => {
    const columns = expandOutputColumns(segmentedResult(), segmentedModel(), { aggregate: true });
    expect(columns.map(c => c.label)).toEqual(['Population (all segments)']);
    const lines = buildResultsCsv(segmentedResult(), segmentedModel(), undefined, [], { aggregate: true }).split('\n');
    expect(lines[0]).toBe('time,Population (all segments)');
    expect(lines[1]).toBe('0,30');
    expect(lines[2]).toBe('1,42');
  });

  test('a comparison export carries the combined column too', () => {
    const key = `s_pop::${ALL_SEGMENTS}`;
    const comparisons = [{
      id: 'c1', label: 'High', chartData: [{ time: 0, [key]: 60 }, { time: 1, [key]: 84 }],
    }];
    const lines = buildResultsCsv(segmentedResult(), segmentedModel(), undefined, comparisons, { aggregate: true }).split('\n');
    expect(lines[0]).toBe('time,Population (all segments),Population (all segments) (High)');
    expect(lines[1]).toBe('0,30,60');
    expect(lines[2]).toBe('1,42,84');
  });

  test('without a scope every element keeps its own column', () => {
    const columns = expandOutputColumns(segmentedResult(), segmentedModel());
    expect(columns.map(c => c.label)).toEqual(['Population[East]', 'Population[West]']);
  });
});
