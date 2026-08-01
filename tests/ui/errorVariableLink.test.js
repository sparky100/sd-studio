import { describe, test, expect } from 'vitest';
import { findErrorVariable } from '../../src/ui/execute/errorVariableLink.js';

const model = {
  stocks: [{ id: 's1', name: 'deferred_backlog' }],
  flows: [{ id: 'f1', name: 'disposal' }],
  auxiliaries: [{ id: 'a1', name: 'condition_cost_factor' }],
  constants: [{ id: 'c1', name: 'base_budget' }],
  tableFunctions: [{ id: 'tf1', name: 'lookup_curve' }],
};

describe('findErrorVariable', () => {
  test('"Variable \'X\' not found in scope" links to a flow', () => {
    expect(findErrorVariable(model, "Variable 'disposal' not found in scope")).toEqual({ id: 'f1', kind: 'flow', name: 'disposal' });
  });

  test('"Unknown variable \'X\'" links to a stock', () => {
    expect(findErrorVariable(model, "Unknown variable 'deferred_backlog'")).toEqual({ id: 's1', kind: 'stock', name: 'deferred_backlog' });
  });

  test('subscript-range error links to the referencing variable', () => {
    expect(findErrorVariable(model, "Variable 'base_budget': references unknown subscript range 'Region'.")).toEqual({ id: 'c1', kind: 'constant', name: 'base_budget' });
  });

  test('per-equation parse-error prefix links to the failing variable', () => {
    expect(findErrorVariable(model, "condition_cost_factor: equation parse error — Unexpected token '+'"))
      .toEqual({ id: 'a1', kind: 'auxiliary', name: 'condition_cost_factor' });
  });

  test('table functions are matched too', () => {
    expect(findErrorVariable(model, "Unknown variable 'lookup_curve'")).toEqual({ id: 'tf1', kind: 'tableFunction', name: 'lookup_curve' });
  });

  test('a quoted token that is not a real variable name does not link (e.g. an operator or token type)', () => {
    expect(findErrorVariable(model, "Unknown operator '+'")).toBeNull();
    expect(findErrorVariable(model, "Unexpected character 'c' in units")).toBeNull();
    expect(findErrorVariable(model, "Expected 'RPAREN' but got 'IDENT'")).toBeNull();
  });

  test('a real-looking pattern whose name is not actually in this model does not link', () => {
    expect(findErrorVariable(model, "Variable 'nonexistent_var' not found in scope")).toBeNull();
  });

  test('an unrelated message with no quoted name does not link', () => {
    expect(findErrorVariable(model, 'Division by zero')).toBeNull();
  });

  test('null/undefined model or message does not throw', () => {
    expect(findErrorVariable(null, "Variable 'disposal' not found in scope")).toBeNull();
    expect(findErrorVariable(model, null)).toBeNull();
    expect(findErrorVariable(model, undefined)).toBeNull();
  });
});
