import { describe, test, expect } from 'vitest';
import { validateModel } from '../../src/engine/validator.js';

function minimal() {
  return {
    stocks: [{ id: 's1', name: 'S', units: 'units', initialEquation: '100', nonNegative: false }],
    flows: [{ id: 'f1', name: 'outflow', units: 'units/year', equation: '0.1 * S', sourceStockId: 's1', destStockId: null, biflow: false }],
    auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { stopTime: 100, dt: 0.25, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false },
  };
}

describe('validateModel', () => {
  test('valid minimal model: 0 errors, 0 warnings', () => {
    const { errors, warnings } = validateModel(minimal());
    expect(errors).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  test('E1: stock with empty equation → error', () => {
    const m = minimal();
    m.stocks[0].initialEquation = '';
    const { errors } = validateModel(m);
    expect(errors.some(e => e.includes('missing initial equation'))).toBe(true);
  });

  test('E2: auxiliary with broken equation syntax → error', () => {
    const m = minimal();
    m.auxiliaries.push({ id: 'a1', name: 'A', units: 'u', equation: '2 + * 3' });
    const { errors } = validateModel(m);
    expect(errors.some(e => e.includes('parse error'))).toBe(true);
  });

  test('E4: two auxiliaries in a cycle → error', () => {
    const m = minimal();
    m.auxiliaries = [
      { id: 'a1', name: 'X', units: '', equation: 'Y' },
      { id: 'a2', name: 'Y', units: '', equation: 'X' },
    ];
    const { errors } = validateModel(m);
    expect(errors.some(e => e.toLowerCase().includes('circular'))).toBe(true);
  });

  test('E5: stock initial equation references another stock → error', () => {
    const m = minimal();
    m.stocks.push({ id: 's2', name: 'T', units: 'units', initialEquation: 'S', nonNegative: false });
    const { errors } = validateModel(m);
    expect(errors.some(e => e.includes('must not reference another stock'))).toBe(true);
  });

  test('E6: DT=0 → error', () => {
    const m = minimal();
    m.experimentDefaults.dt = 0;
    const { errors } = validateModel(m);
    expect(errors.some(e => e.includes('DT'))).toBe(true);
  });

  test('W1: variable with empty units → warning', () => {
    const m = minimal();
    m.stocks[0].units = '';
    const { warnings } = validateModel(m);
    expect(warnings.some(w => w.includes('no units'))).toBe(true);
  });

  test('W7: equation adds two variables with different units → warning', () => {
    const m = minimal();
    m.auxiliaries.push(
      { id: 'a1', name: 'A', units: 'people', equation: '10' },
      { id: 'a2', name: 'B', units: 'month', equation: '5' },
      { id: 'a3', name: 'C', units: 'people', equation: 'A + B' },
    );
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /incompatible units 'people' and 'month'/.test(w))).toBe(true);
  });

  test('W7: matching units added together → no warning', () => {
    const m = minimal();
    m.auxiliaries.push(
      { id: 'a1', name: 'A', units: 'people', equation: '10' },
      { id: 'a2', name: 'B', units: 'people', equation: '5' },
      { id: 'a3', name: 'C', units: 'people', equation: 'A + B' },
    );
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /incompatible units/.test(w))).toBe(false);
  });

  test('W7: a variable with blank units never triggers a mismatch (unknown, not guessed)', () => {
    const m = minimal();
    m.auxiliaries.push(
      { id: 'a1', name: 'A', units: 'people', equation: '10' },
      { id: 'a2', name: 'B', units: '', equation: '5' },
      { id: 'a3', name: 'C', units: '', equation: 'A + B' },
    );
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /incompatible units/.test(w))).toBe(false);
  });

  test('W8: a variable referencing a deleted sector → warning', () => {
    const m = minimal();
    m.sectors = [{ id: 'sec1', name: 'Production', color: '#3498DB' }];
    m.stocks[0].sectorId = 'sec_gone';
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /references a sector that no longer exists/.test(w))).toBe(true);
  });

  test('W8: a valid sector reference produces no warning', () => {
    const m = minimal();
    m.sectors = [{ id: 'sec1', name: 'Production', color: '#3498DB' }];
    m.stocks[0].sectorId = 'sec1';
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /sector/.test(w))).toBe(false);
  });

  test("W9: a constant named 'AND' → reserved-word warning", () => {
    const m = minimal();
    m.constants.push({ id: 'c1', name: 'AND', units: '', value: 1 });
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /reserved word/.test(w) && w.includes("'AND'"))).toBe(true);
  });

  test('W4: stock with no flows → warning', () => {
    const m = minimal();
    m.stocks.push({ id: 's2', name: 'Isolated', units: 'units', initialEquation: '50', nonNegative: false });
    const { warnings } = validateModel(m);
    expect(warnings.some(w => w.includes('Isolated') && w.includes('no flows'))).toBe(true);
  });

  test('LOOKUP referencing a real table function → no error', () => {
    const m = minimal();
    m.tableFunctions = [{ id: 'tf1', name: 'revenueTable', inputVariableId: null, xyData: [{x:0,y:0},{x:100,y:1000}], interpolation: 'linear' }];
    m.auxiliaries = [{ id: 'a1', name: 'revenue', units: 'dollars', equation: 'LOOKUP(revenueTable, S)' }];
    const { errors } = validateModel(m);
    expect(errors.some(e => e.includes('LOOKUP'))).toBe(false);
  });

  test('LOOKUP with first arg not a Var → error', () => {
    const m = minimal();
    m.tableFunctions = [{ id: 'tf1', name: 't', inputVariableId: null, xyData: [{x:0,y:0},{x:1,y:1}], interpolation: 'linear' }];
    m.auxiliaries = [{ id: 'a1', name: 'bad', units: '', equation: 'LOOKUP(1+2, S)' }];
    const { errors } = validateModel(m);
    expect(errors.some(e => e.includes('first argument must be a table function name'))).toBe(true);
  });

  test('LOOKUP with a non-table-function variable → error', () => {
    const m = minimal();
    m.constants = [{ id: 'c1', name: 'growthRate', units: '', value: 1 }];
    m.auxiliaries = [{ id: 'a1', name: 'bad', units: '', equation: 'LOOKUP(growthRate, S)' }];
    const { errors } = validateModel(m);
    expect(errors.some(e => e.includes('is not a table function'))).toBe(true);
  });
});
