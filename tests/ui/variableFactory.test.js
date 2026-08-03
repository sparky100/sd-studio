import { describe, test, expect } from 'vitest';
import { createVariable, VARIABLE_LIST_KEY } from '../../src/ui/shared/variableFactory.js';

describe('createVariable', () => {
  test('produces the canonical fresh rows addNode used to build', () => {
    expect(createVariable('stock', 'id', 2)).toEqual({
      id: 'id', name: 'Amount 3', units: '', initialEquation: '0', nonNegative: false, description: '',
    });
    expect(createVariable('flow', 'id', 0)).toEqual({
      id: 'id', name: 'Flow 1', units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '',
    });
    expect(createVariable('auxiliary', 'id', 1)).toEqual({
      id: 'id', name: 'Calculation 2', units: '', equation: '0', description: '',
    });
    expect(createVariable('constant', 'id', 4)).toEqual({
      id: 'id', name: 'Constant 5', units: '', value: 1, min: null, max: null, description: '',
    });
    expect(createVariable('tableFunction', 'id', 0)).toEqual({
      id: 'id', name: 'Table 1', inputVariableId: null, outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear',
    });
    expect(createVariable('annotation', 'id', 0)).toEqual({ id: 'id', text: '', color: null });
  });

  test('auto-names count from index + 1 (matches palette add behavior)', () => {
    expect(createVariable('stock', 'a', 0).name).toBe('Amount 1');
    expect(createVariable('constant', 'a', 9).name).toBe('Constant 10');
  });

  test('unknown kinds throw instead of silently building a broken row', () => {
    expect(() => createVariable('bogus', 'id', 0)).toThrow(/Unknown variable kind/);
  });
});

describe('VARIABLE_LIST_KEY', () => {
  test('maps every addable kind to its model array', () => {
    expect(VARIABLE_LIST_KEY).toEqual({
      stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants',
      tableFunction: 'tableFunctions', annotation: 'annotations',
    });
  });
});
