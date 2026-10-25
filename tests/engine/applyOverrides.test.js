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

  // Regression: `description` (FormsEditor's "Description (optional)"
  // field) is real per-variable data today but was dropped on the floor
  // by this function — LiveParameterSliders/ScenarioPanel had no way to
  // show it. Threaded through for both constants and stocks.
  test('carries a constant\'s description onto its row when set', () => {
    const m = baseModel();
    m.constants[0].description = 'Fraction of demand added per period.';
    const list = listOverridableVariables(m);
    expect(list.find(v => v.id === 'c1').description).toBe('Fraction of demand added per period.');
  });

  test('carries a stock\'s description onto its row when set', () => {
    const m = baseModel();
    m.stocks[0].description = 'Units currently on hand.';
    const list = listOverridableVariables(m);
    expect(list.find(v => v.id === 's1').description).toBe('Units currently on hand.');
  });

  // A description-less variable must not gain a `description: ''`/undefined
  // key — an unconditional default would break the exact-shape `toEqual`
  // assertion in the very first test above (list of plain {id, baseId,
  // name, kind, value} objects, no `description` key at all).
  test('omits the description key entirely when the underlying variable has none', () => {
    const list = listOverridableVariables(baseModel());
    expect(list.every(v => !('description' in v))).toBe(true);
  });

  // Subscripted constants only reach this path via the "all elements"
  // fallback (>EXPAND_ELEMENT_LIMIT) or per-element expansion — both reuse
  // the SAME parent description, not a copy split per element.
  test('a subscripted constant\'s expanded per-element rows all share the parent description', () => {
    const m = baseModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.constants.push({ id: 'c2', name: 'arr', value: { East: 1, West: 2 }, subscript: 'region', description: 'Regional split.' });
    const list = listOverridableVariables(m);
    const rows = list.filter(v => v.baseId === 'c2');
    expect(rows).toHaveLength(2);
    expect(rows.every(v => v.description === 'Regional split.')).toBe(true);
  });

  // Regression: min/max (FormsEditor's "Min (optional)"/"Max (optional)"
  // fields) were dropped on the floor by this function, same bug class as
  // the description regression above — computeSliderRange (sliderUtils.js)
  // needs them to render a Live Parameter Slider at the author's actual
  // range instead of silently falling back to a synthetic ±50%-of-value
  // range. Threaded through alongside displayAsPercent.
  test('carries a constant\'s min/max/displayAsPercent onto its row when set', () => {
    const m = baseModel();
    m.constants[0].min = 0;
    m.constants[0].max = 1;
    m.constants[0].displayAsPercent = true;
    const list = listOverridableVariables(m);
    const row = list.find(v => v.id === 'c1');
    expect(row.min).toBe(0);
    expect(row.max).toBe(1);
    expect(row.displayAsPercent).toBe(true);
  });

  // A bounds-less variable (the common case — min/max are optional fields)
  // must not gain `min`/`max` keys at all, same "never an always-present
  // key" contract as description — an unconditional default would break
  // the exact-shape `toEqual` assertion in the very first test above.
  test('omits min/max/displayAsPercent keys entirely when the constant has none', () => {
    const list = listOverridableVariables(baseModel());
    const row = list.find(v => v.id === 'c1');
    expect('min' in row).toBe(false);
    expect('max' in row).toBe(false);
    expect('displayAsPercent' in row).toBe(false);
  });

  // Subscripted elements share the parent constant's bounds — there is no
  // per-element min/max in the data model, same reasoning as the shared
  // per-element description above.
  test('a subscripted constant\'s expanded per-element rows all share the parent min/max', () => {
    const m = baseModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.constants.push({ id: 'c2', name: 'arr', value: { East: 1, West: 2 }, subscript: 'region', min: 0, max: 100 });
    const list = listOverridableVariables(m);
    const rows = list.filter(v => v.baseId === 'c2');
    expect(rows).toHaveLength(2);
    expect(rows.every(v => v.min === 0 && v.max === 100)).toBe(true);
  });
});

  // A range too large to list element by element is offered as ONE explicit
  // uniform row — never silently dropped, and labelled with the element count
  // so the person knows what the single slider applies to.
  test('a large range is one uniform row that says how many elements it covers', () => {
    const m = baseModel();
    const elements = Array.from({ length: 20 }, (_, i) => `E${i + 1}`);
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements }];
    m.constants.push({ id: 'c2', name: 'arr', value: Object.fromEntries(elements.map(e => [e, 1])), subscript: 'region' });
    const rows = listOverridableVariables(m).filter(v => v.baseId === 'c2');
    expect(rows).toHaveLength(1);
    expect(rows[0].uniform).toBe(true);
    expect(rows[0].elementCount).toBe(20);
    expect(rows[0].name).toBe('arr (all 20 elements)');
    expect(rows[0].id).toBe('c2');
  });

  // Per-element bounds are the one place a segment may legitimately need a
  // different slider range; an element without its own uses the parent's.
  test('an element can set its own bounds and falls back to the parent bounds', () => {
    const m = baseModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.constants.push({
      id: 'c2', name: 'arr', value: { East: 1, West: 2 }, subscript: 'region',
      min: 0, max: 10,
      elementBounds: { East: { min: 5, max: 6, displayAsPercent: true } },
    });
    const rows = listOverridableVariables(m).filter(v => v.baseId === 'c2');
    const east = rows.find(r => r.name === 'arr[East]');
    const west = rows.find(r => r.name === 'arr[West]');
    expect(east).toMatchObject({ min: 5, max: 6, displayAsPercent: true });
    expect(west).toMatchObject({ min: 0, max: 10 });
    expect(west.displayAsPercent).toBeUndefined();
  });

  test('an element can set its own description, and the others keep the parent\'s', () => {
    const m = baseModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.constants.push({
      id: 'c2', name: 'arr', value: { East: 1, West: 2 }, subscript: 'region',
      description: 'Regional split.', elementDescriptions: { East: 'East only.' },
    });
    const rows = listOverridableVariables(m).filter(v => v.baseId === 'c2');
    expect(rows.find(r => r.name === 'arr[East]').description).toBe('East only.');
    expect(rows.find(r => r.name === 'arr[West]').description).toBe('Regional split.');
  });

  test('an element description with no parent description stays absent on the other elements', () => {
    const m = baseModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.constants.push({
      id: 'c2', name: 'arr', value: { East: 1, West: 2 }, subscript: 'region',
      elementDescriptions: { East: 'East only.' },
    });
    const rows = listOverridableVariables(m).filter(v => v.baseId === 'c2');
    expect(rows.find(r => r.name === 'arr[East]').description).toBe('East only.');
    expect('description' in rows.find(r => r.name === 'arr[West]')).toBe(false);
  });
