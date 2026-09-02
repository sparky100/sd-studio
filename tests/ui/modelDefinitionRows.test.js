import { describe, test, expect } from 'vitest';
import { buildRows, TYPE_LABEL, KIND_CONFIG } from '../../src/reports/modelDefinitionRows.js';

function model() {
  return {
    stocks: [{ id: 's1', name: 'Inventory', units: 'units' }],
    flows: [{ id: 'f1', name: 'Shipment Rate', equation: '"Growth Rate" * 2', destStockId: 's1' }],
    auxiliaries: [{ id: 'a1', name: 'Doubled', equation: '"Growth Rate" * 2' }],
    constants: [{ id: 'c1', name: 'Growth Rate', value: 5, min: 0, max: 10 }],
  };
}

describe('buildRows', () => {
  test('one row per variable, tagged with its type label', () => {
    const rows = buildRows(model());
    expect(rows).toHaveLength(4);
    expect(rows.find(r => r.name === 'Inventory').typeLabel).toBe(TYPE_LABEL.stocks);
    expect(rows.find(r => r.name === 'Growth Rate').typeLabel).toBe(TYPE_LABEL.constants);
  });

  test('formulaText: a flow/auxiliary\'s equation, a stock\'s initialEquation, a constant\'s bare value', () => {
    const rows = buildRows(model());
    expect(rows.find(r => r.name === 'Shipment Rate').formulaText).toBe('"Growth Rate" * 2');
    expect(rows.find(r => r.name === 'Growth Rate').formulaText).toBe('5');
  });

  test('dependents come from parsing the equation graph, constants always empty (no eqField)', () => {
    const rows = buildRows(model());
    expect(rows.find(r => r.name === 'Shipment Rate').dependents).toEqual(['Growth Rate']);
    expect(rows.find(r => r.name === 'Doubled').dependents).toEqual(['Growth Rate']);
    expect(rows.find(r => r.name === 'Growth Rate').dependents).toEqual([]);
  });

  test('influences are the mirror of dependents', () => {
    const rows = buildRows(model());
    const influences = rows.find(r => r.name === 'Growth Rate').influences;
    expect(influences).toContain('Shipment Rate');
    expect(influences).toContain('Doubled');
  });

  test('a flow always influences the stock its pipe touches, even with no equation reference to it', () => {
    const rows = buildRows(model());
    expect(rows.find(r => r.name === 'Shipment Rate').influences).toEqual(['Inventory']);
  });

  test('a stock\'s inflows/outflows come from flow topology (sourceStockId/destStockId), not its equation', () => {
    const rows = buildRows(model());
    expect(rows.find(r => r.name === 'Inventory').inflows).toEqual(['Shipment Rate']);
    expect(rows.find(r => r.name === 'Inventory').outflows).toEqual([]);
  });

  test('non-stock rows have no inflows/outflows', () => {
    const rows = buildRows(model());
    expect(rows.find(r => r.name === 'Growth Rate').inflows).toEqual([]);
    expect(rows.find(r => r.name === 'Growth Rate').outflows).toEqual([]);
  });

  test('min/max ride along for a constant, undefined for kinds with no such fields', () => {
    const rows = buildRows(model());
    expect(rows.find(r => r.name === 'Growth Rate').min).toBe(0);
    expect(rows.find(r => r.name === 'Growth Rate').max).toBe(10);
    expect(rows.find(r => r.name === 'Inventory').min).toBeUndefined();
  });

  test('KIND_CONFIG fixes the group order stocks/flows/auxiliaries/constants', () => {
    expect(KIND_CONFIG.map(cfg => cfg.key)).toEqual(['stocks', 'flows', 'auxiliaries', 'constants']);
  });

  test('an empty model produces no rows, not a crash', () => {
    expect(buildRows({})).toEqual([]);
  });
});
