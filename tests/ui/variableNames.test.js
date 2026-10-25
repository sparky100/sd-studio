import { describe, test, expect } from 'vitest';
import { getVariableNames } from '../../src/ui/editors/variableNames.js';

const model = {
  stocks: [{ id: 's1', name: 'Population' }, { id: 's2', name: 'Resources' }],
  flows: [{ id: 'f1', name: 'births' }],
  auxiliaries: [{ id: 'a1', name: 'birthRate' }, { id: 'a2', name: 'deathRate' }],
  constants: [{ id: 'c1', name: 'alpha' }],
  tableFunctions: [],
};

describe('getVariableNames', () => {
  test("'stock-initial' context: only constants, no TIME, no stocks", () => {
    const names = getVariableNames(model, 'stock-initial');
    expect(names.has('alpha')).toBe(true);
    expect(names.has('TIME')).toBe(false);
    expect(names.has('Population')).toBe(false);
    expect(names.has('births')).toBe(false);
  });

  test("'stock-initial' includes an initial-evaluable auxiliary, not a stock-dependent one", () => {
    // The "named initial steps" work lets a stock start from an auxiliary
    // built only from constants, TIME/DATE and LOOKUP. The editor must accept
    // the same names the validator and integrator do, or a valid initial like
    // `uncapped_unit_rate` is flagged "isn't a variable in this model".
    const m = {
      stocks: [{ id: 's1', name: 'Population', initialEquation: '1' }],
      flows: [],
      auxiliaries: [
        { id: 'a1', name: 'opening_rate', equation: 'base * 2' },      // constant-only → valid
        { id: 'a2', name: 'live_rate', equation: 'Population * 2' },   // reads a stock → not initial
      ],
      constants: [{ id: 'c1', name: 'base', value: 3 }],
      tableFunctions: [],
    };
    const names = getVariableNames(m, 'stock-initial');
    expect(names.has('base')).toBe(true);
    expect(names.has('opening_rate')).toBe(true);
    expect(names.has('live_rate')).toBe(false);
    expect(names.has('Population')).toBe(false);
  });

  test("'flow' context: stocks + other flows + auxiliaries + constants + TIME, excluding self", () => {
    const names = getVariableNames(model, 'flow');
    expect(names.has('Population')).toBe(true);
    expect(names.has('births')).toBe(true); // flows may reference other flows
    expect(names.has('birthRate')).toBe(true);
    expect(names.has('alpha')).toBe(true);
    expect(names.has('TIME')).toBe(true);

    // a flow's own name is not valid in its own equation
    expect(getVariableNames(model, 'flow', 'f1').has('births')).toBe(false);
  });

  test("'auxiliary' context with excludeId: excludes self, includes others and flows", () => {
    const names = getVariableNames(model, 'auxiliary', 'a1');
    expect(names.has('birthRate')).toBe(false);  // a1 is excluded
    expect(names.has('deathRate')).toBe(true);
    expect(names.has('births')).toBe(true); // a calculation may read a flow's rate
    expect(names.has('TIME')).toBe(true);
  });

  test('No duplicate names in any context', () => {
    const names = getVariableNames(model, 'flow');
    const arr = [...names];
    const unique = new Set(arr);
    expect(arr.length).toBe(unique.size);
  });
});
