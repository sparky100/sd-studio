import { describe, test, expect } from 'vitest';
import { buildResultsCsv, buildDefinitionsCsv } from '../../src/reports/csvExport.js';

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
  });

  test('one data row per time step, in order', () => {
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
