import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { applyOverrides, listOverridableVariables } from '../../src/engine/applyOverrides.js';
import { buildMonteCarloRuns } from '../../src/engine/monteCarlo.js';

// 3I (FN-08/ADR-033): SUM/MEAN/VMAX/VMIN aggregations + arrayed overrides.

const defaults = { stopTime: 5, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false };

const REGION = { id: 'region', name: 'Region', elements: ['North', 'South', 'East'] };
const PRODUCT = { id: 'product', name: 'Product', elements: ['A', 'B'] };

function run(model, config = {}) {
  return buildModel({
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
    subscriptRanges: [REGION, PRODUCT],
    experimentDefaults: { ...defaults },
    ...model,
  }, { ...defaults, ...config }).run();
}

describe('aggregation builtins — full reduction over elements', () => {
  const popModel = () => ({
    constants: [{ id: 'c1', name: 'pop', units: '', subscripts: ['region'], value: { North: 10, South: 20, East: 30 } }],
    auxiliaries: [
      { id: 'a1', name: 'total', units: '', equation: 'SUM(pop)' },
      { id: 'a2', name: 'avg', units: '', equation: 'MEAN(pop)' },
      { id: 'a3', name: 'biggest', units: '', equation: 'VMAX(pop)' },
      { id: 'a4', name: 'smallest', units: '', equation: 'VMIN(pop)' },
    ],
  });

  test('SUM/MEAN/VMAX/VMIN over a subscripted constant', () => {
    const r = run(popModel(), { outputVariables: ['a1', 'a2', 'a3', 'a4'] });
    expect(r.timeSeries['a1'][0]).toBe(60);
    expect(r.timeSeries['a2'][0]).toBe(20);
    expect(r.timeSeries['a3'][0]).toBe(30);
    expect(r.timeSeries['a4'][0]).toBe(10);
  });

  test('SUM over a subscripted STOCK tracks its integrated elements', () => {
    const r = run({
      stocks: [{ id: 's1', name: 'inv', units: '', subscripts: ['region'], initialEquation: '10', nonNegative: false }],
      flows: [{ id: 'f1', name: 'fill', units: '', subscripts: ['region'], equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
      auxiliaries: [{ id: 'a1', name: 'total', units: '', equation: 'SUM(inv)' }],
    }, { outputVariables: ['a1'] });
    // 3 regions × (10 + t): totals 30, 33, 36, ...
    expect(r.timeSeries['a1'].slice(0, 3)).toEqual([30, 33, 36]);
  });

  test('SUM over an evaluated subscripted auxiliary (dependency-ordered)', () => {
    const r = run({
      constants: [{ id: 'c1', name: 'pop', units: '', subscripts: ['region'], value: { North: 10, South: 20, East: 30 } }],
      auxiliaries: [
        { id: 'a1', name: 'doubled', units: '', subscripts: ['region'], equation: 'pop * 2' },
        { id: 'a2', name: 'total', units: '', equation: 'SUM(doubled)' },
      ],
    }, { outputVariables: ['a2'] });
    expect(r.timeSeries['a2'][0]).toBe(120);
  });

  test('full reduction over a 2-D variable covers every composite element', () => {
    const r = run({
      constants: [{ id: 'c1', name: 'grid', units: '', subscripts: ['region', 'product'], value: { 'North|A': 1, 'North|B': 2, 'South|A': 3, 'South|B': 4, 'East|A': 5, 'East|B': 6 } }],
      auxiliaries: [{ id: 'a1', name: 'total', units: '', equation: 'SUM(grid)' }],
    }, { outputVariables: ['a1'] });
    expect(r.timeSeries['a1'][0]).toBe(21);
  });

  test('an aggregation result is a scalar usable inside larger expressions', () => {
    const r = run({
      constants: [{ id: 'c1', name: 'pop', units: '', subscripts: ['region'], value: { North: 10, South: 20, East: 30 } }],
      auxiliaries: [{ id: 'a1', name: 'share', units: '', equation: '30 / SUM(pop)' }],
    }, { outputVariables: ['a1'] });
    expect(r.timeSeries['a1'][0]).toBeCloseTo(0.5, 10);
  });
});

describe('aggregation validation', () => {
  function m(equation, extra = {}) {
    return {
      stocks: [], flows: [],
      constants: [{ id: 'c1', name: 'pop', units: '', subscripts: ['region'], value: { North: 1, South: 2, East: 3 } },
                  { id: 'c2', name: 'scalar_k', units: '', value: 5 }],
      auxiliaries: [{ id: 'a1', name: 'agg', units: '', equation }],
      tableFunctions: [], causalLinks: [], goals: [],
      subscriptRanges: [REGION],
      experimentDefaults: { ...defaults },
      ...extra,
    };
  }

  test('SUM over a subscripted variable passes', () => {
    expect(validateModel(m('SUM(pop)')).errors).toHaveLength(0);
  });

  test('SUM over a scalar is an error', () => {
    expect(validateModel(m('SUM(scalar_k)')).errors.some(e => e.includes("isn't subscripted"))).toBe(true);
  });

  test('SUM of an expression (not a bare name) is an error', () => {
    expect(validateModel(m('SUM(pop * 2)')).errors.some(e => e.includes('expects a subscripted variable'))).toBe(true);
  });

  test('a bare subscripted reference OUTSIDE an aggregation is still the strict error it always was', () => {
    expect(validateModel(m('pop * 2')).errors.some(e => e.includes('must be referenced as'))).toBe(true);
  });
});

describe('arrayed overrides (applyOverrides + listOverridableVariables)', () => {
  const arrModel = () => ({
    stocks: [{ id: 's1', name: 'inv', subscripts: ['region'], initialEquation: '10', nonNegative: false }],
    flows: [], auxiliaries: [],
    constants: [{ id: 'c1', name: 'pop', subscripts: ['region'], value: { North: 10, South: 20, East: 30 } }],
    tableFunctions: [], causalLinks: [], goals: [],
    subscriptRanges: [REGION],
    experimentDefaults: { ...defaults },
  });

  test('an id::element key overrides one element, leaving the others untouched', () => {
    const { model, skipped } = applyOverrides(arrModel(), { 'c1::South': 99 });
    expect(skipped).toEqual([]);
    expect(model.constants[0].value).toEqual({ North: 10, South: 99, East: 30 });
  });

  test('a plain id on a subscripted constant applies uniformly to every element', () => {
    const { model } = applyOverrides(arrModel(), { c1: 7 });
    expect(model.constants[0].value).toEqual({ North: 7, South: 7, East: 7 });
  });

  test('a stock element override lands in exceptEquations; uniform rewrites the default and clears exceptions', () => {
    const perElement = applyOverrides(arrModel(), { 's1::East': 42 });
    expect(perElement.model.stocks[0].exceptEquations).toEqual({ East: '42' });
    expect(perElement.model.stocks[0].initialEquation).toBe('10');
    const uniform = applyOverrides(perElement.model, { s1: 5 });
    expect(uniform.model.stocks[0].initialEquation).toBe('5');
    expect(uniform.model.stocks[0].exceptEquations).toEqual({});
  });

  test('an unknown element is skipped and reported', () => {
    const { model, skipped } = applyOverrides(arrModel(), { 'c1::Atlantis': 1 });
    expect(skipped).toEqual(['c1::Atlantis']);
    expect(model.constants[0].value).toEqual({ North: 10, South: 20, East: 30 });
  });

  test('listOverridableVariables expands small element sets per element', () => {
    const list = listOverridableVariables(arrModel());
    const ids = list.map(v => v.id);
    expect(ids).toContain('c1::North');
    expect(ids).toContain('c1::South');
    expect(ids).toContain('s1::East');
    const row = list.find(v => v.id === 'c1::South');
    expect(row.name).toBe('pop[South]');
    expect(row.baseId).toBe('c1');
    expect(row.value).toBe(20);
  });

  test('a large element set collapses to one uniform row instead of flooding the list', () => {
    const bigRange = { id: 'big', name: 'Big', elements: Array.from({ length: 20 }, (_, i) => `E${i}`) };
    const m = { ...arrModel(), subscriptRanges: [REGION, bigRange] };
    m.constants.push({ id: 'c9', name: 'wide', subscripts: ['big'], value: {} });
    const list = listOverridableVariables(m);
    const wide = list.filter(v => v.baseId === 'c9');
    expect(wide).toHaveLength(1);
    expect(wide[0].id).toBe('c9');
    expect(wide[0].name).toBe('wide (all 20 elements)');
    expect(wide[0].uniform).toBe(true);
    expect(wide[0].elementCount).toBe(20);
  });

  test('an overridden run actually simulates with the per-element value (end to end)', () => {
    const m = {
      ...arrModel(),
      auxiliaries: [{ id: 'a1', name: 'total', units: '', equation: 'SUM(pop)' }],
    };
    const { model } = applyOverrides(m, { 'c1::North': 100 });
    const r = buildModel(model, { ...defaults, outputVariables: ['a1'] }).run();
    expect(r.timeSeries['a1'][0]).toBe(150); // 100 + 20 + 30
  });

  test('Monte Carlo per-element paramSpecs flow through buildMonteCarloRuns', () => {
    const specs = [{ id: 'c1::North', name: 'pop[North]', distribution: { kind: 'uniform', min: 5, max: 6 } }];
    const { runs } = buildMonteCarloRuns(specs, arrModel(), defaults, 3, 42);
    expect(runs).toHaveLength(3);
    for (const rn of runs) {
      const v = rn.modelJson.constants[0].value;
      expect(v.North).toBeGreaterThanOrEqual(5);
      expect(v.North).toBeLessThanOrEqual(6);
      expect(v.South).toBe(20); // untouched
    }
  });
});
