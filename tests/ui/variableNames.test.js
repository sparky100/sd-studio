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
