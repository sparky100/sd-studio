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

  test('skips (does not corrupt) a subscripted constant rather than overwriting its per-element value map', () => {
    const m = baseModel();
    m.constants.push({ id: 'c2', name: 'arr', value: { East: 1, West: 2 }, subscript: 'region' });
    const { model, skipped } = applyOverrides(m, { c2: 99 });
    expect(skipped).toEqual(['c2']);
    expect(model.constants.find(c => c.id === 'c2').value).toEqual({ East: 1, West: 2 });
  });

  // Regression: a multi-dimensional (Phase 3) variable only ever sets the
  // plural `subscripts` array, never the legacy singular `subscript` field —
  // a guard that checked `.subscript` alone would have missed it entirely
  // and let a multi-dim constant's per-element value map get silently
  // clobbered by a single override number.
  test('skips a multi-dimensional (subscripts array, no legacy subscript field) constant too', () => {
    const m = baseModel();
    m.constants.push({ id: 'c3', name: 'grid', value: { 'East|Widget': 1 }, subscripts: ['region', 'product'] });
    const { model, skipped } = applyOverrides(m, { c3: 99 });
    expect(skipped).toEqual(['c3']);
    expect(model.constants.find(c => c.id === 'c3').value).toEqual({ 'East|Widget': 1 });
  });
});

describe('listOverridableVariables', () => {
  test('lists constants and stocks only', () => {
    const list = listOverridableVariables(baseModel());
    expect(list).toEqual([
      { id: 'c1', baseId: 'c1', name: 'rate', kind: 'constant', value: 0.5 },
      { id: 's1', baseId: 's1', name: 'S', kind: 'stock-initial', value: 10 },
    ]);
  });

  test('excludes subscripted constants and stocks', () => {
    const m = baseModel();
    m.constants.push({ id: 'c2', name: 'arr', value: { East: 1 }, subscript: 'region' });
    m.stocks.push({ id: 's2', name: 'S2', initialEquation: '5', subscript: 'region' });
    const list = listOverridableVariables(m);
    expect(list.map(v => v.id)).toEqual(['c1', 's1']);
  });

  test('excludes a multi-dimensional (subscripts array) constant too', () => {
    const m = baseModel();
    m.constants.push({ id: 'c3', name: 'grid', value: { 'East|Widget': 1 }, subscripts: ['region', 'product'] });
    const list = listOverridableVariables(m);
    expect(list.map(v => v.id)).toEqual(['c1', 's1']);
  });
});
