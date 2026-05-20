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

  test('W4: stock with no flows → warning', () => {
    const m = minimal();
    m.stocks.push({ id: 's2', name: 'Isolated', units: 'units', initialEquation: '50', nonNegative: false });
    const { warnings } = validateModel(m);
    expect(warnings.some(w => w.includes('Isolated') && w.includes('no flows'))).toBe(true);
  });
});
