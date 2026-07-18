import { describe, test, expect } from 'vitest';
import { applyOverrides, listOverridableVariables } from '../../src/engine/applyOverrides.js';

function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'S', units: 'units', initialEquation: '10', nonNegative: false }],
    flows: [],
    auxiliaries: [],
    constants: [{ id: 'c1', name: 'rate', units: '1/time', value: 0.5, min: null, max: null }],
    tableFunctions: [], causalLinks: [], goals: [],
  };
}

describe('applyOverrides', () => {
  test('overrides a constant value', () => {
    const { model, skipped } = applyOverrides(baseModel(), { c1: 0.9 });
    expect(model.constants[0].value).toBe(0.9);
    expect(skipped).toEqual([]);
  });

  test('overrides a stock initial condition', () => {
    const { model, skipped } = applyOverrides(baseModel(), { s1: 25 });
    expect(model.stocks[0].initialEquation).toBe('25');
    expect(skipped).toEqual([]);
  });

  test('does not mutate the input model', () => {
    const original = baseModel();
    const snapshot = JSON.parse(JSON.stringify(original));
    applyOverrides(original, { c1: 999 });
    expect(original).toEqual(snapshot);
  });

  test('unknown ids are skipped, not thrown', () => {
    const { model, skipped } = applyOverrides(baseModel(), { nope: 1 });
    expect(skipped).toEqual(['nope']);
    expect(model.constants[0].value).toBe(0.5);
  });

  test('empty overrides returns the same model unchanged', () => {
    const original = baseModel();
    const { model, skipped } = applyOverrides(original, {});
    expect(model).toBe(original);
    expect(skipped).toEqual([]);
  });
});

describe('listOverridableVariables', () => {
  test('lists constants and stocks only', () => {
    const list = listOverridableVariables(baseModel());
    expect(list).toEqual([
      { id: 'c1', name: 'rate', kind: 'Constant', value: 0.5 },
      { id: 's1', name: 'S', kind: 'Stock (initial)', value: 10 },
    ]);
  });
});
