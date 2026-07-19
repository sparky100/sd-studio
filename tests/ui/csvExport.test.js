import { describe, test, expect } from 'vitest';
import { buildResultsCsv } from '../../src/reports/csvExport.js';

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
});
