import { describe, test, expect } from 'vitest';
import { findErrorVariable, findValidationMessageVariable } from '../../src/ui/execute/errorVariableLink.js';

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

  // Regression: the non-finite (NaN/Infinity) guard's error messages weren't
  // in PATTERNS at all when first added, so the error banner's "Go to
  // <kind> '<name>'" deep link silently never appeared for exactly the
  // errors that guard exists to surface.
  test("the non-finite guard's flow/aux message links to the failing variable", () => {
    expect(findErrorVariable(model, "Variable 'disposal' evaluated to NaN at TIME=0 — check for a DELAY/SMOOTH/INITIAL call nested inside a larger expression, a division that can hit zero, or a negative input to SQRT/LN."))
      .toEqual({ id: 'f1', kind: 'flow', name: 'disposal' });
  });

  test("the non-finite guard's message for a subscripted element strips the [element] suffix before matching", () => {
    expect(findErrorVariable(model, "Variable 'disposal[East]' evaluated to Infinity at TIME=2.5 — check for a DELAY/SMOOTH/INITIAL call nested inside a larger expression, a division that can hit zero, or a negative input to SQRT/LN."))
      .toEqual({ id: 'f1', kind: 'flow', name: 'disposal' });
  });

  test("the non-finite guard's stock-initial-equation message links to the failing stock", () => {
    expect(findErrorVariable(model, "Stock 'deferred_backlog' initial equation evaluated to NaN — check for a division that can hit zero or a negative input to SQRT/LN."))
      .toEqual({ id: 's1', kind: 'stock', name: 'deferred_backlog' });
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

describe('findValidationMessageVariable', () => {
  test('links a "<Label> \'name\': ..." message to the named variable', () => {
    expect(findValidationMessageVariable(model, "Flow 'disposal': equation parse error — Unknown variable 'x'"))
      .toEqual({ id: 'f1', kind: 'flow', name: 'disposal' });
  });

  test('links a missing-equation message', () => {
    expect(findValidationMessageVariable(model, "Amount 'deferred_backlog': missing initial equation."))
      .toEqual({ id: 's1', kind: 'stock', name: 'deferred_backlog' });
  });

  test('links a leading-quote-only message (no label prefix)', () => {
    expect(findValidationMessageVariable(model, "'disposal': 'x[Bad]' — 'Bad' is not an element of subscript range 'Region'."))
      .toEqual({ id: 'f1', kind: 'flow', name: 'disposal' });
  });

  test('a table-function message links to the table function', () => {
    expect(findValidationMessageVariable(model, "Table function 'lookup_curve': input variable 'x' is subscripted — table functions do not yet support subscripted inputs."))
      .toEqual({ id: 'tf1', kind: 'tableFunction', name: 'lookup_curve' });
  });

  test('a message naming no real variable does not link', () => {
    expect(findValidationMessageVariable(model, "Unexpected operator 'xyz'")).toBeNull();
  });

  test('a message with no quoted name at all does not link', () => {
    expect(findValidationMessageVariable(model, 'Experiment: DT must be positive.')).toBeNull();
    expect(findValidationMessageVariable(model, 'Circular dependency among auxiliaries, flows, or table functions: a, b, c')).toBeNull();
  });

  test('null/undefined model or message does not throw', () => {
    expect(findValidationMessageVariable(null, "Flow 'disposal': missing equation.")).toBeNull();
    expect(findValidationMessageVariable(model, null)).toBeNull();
    expect(findValidationMessageVariable(model, undefined)).toBeNull();
  });

  // Regression: nothing stops a variable from being named with an embedded
  // apostrophe (e.g. "Bob's Rate") — the old regex ([^']+) stopped at the
  // FIRST quote it found, truncating the match to "Bob" instead of the full
  // name, which then failed to resolve against the model at all.
  test("a variable name containing an apostrophe still links correctly", () => {
    const modelWithApostrophe = { ...model, auxiliaries: [{ id: 'a2', name: "Bob's Rate" }] };
    expect(findValidationMessageVariable(modelWithApostrophe, "Calculation 'Bob's Rate': missing equation."))
      .toEqual({ id: 'a2', kind: 'auxiliary', name: "Bob's Rate" });
  });
});
