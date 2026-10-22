import { describe, test, expect } from 'vitest';
import {
  renameSubscriptElement, renameOverrideKeys, renameOverrideKeyList, planSubscriptElementRemoval,
  removeSubscriptElement, elementNameProblem, SubscriptElementError,
} from '../../src/engine/subscriptElements.js';
import { findSubscriptIndexSpans } from '../../src/engine/equations.js';
import { validateModel } from '../../src/engine/validator.js';
import { buildModel } from '../../src/engine/index.js';

// Renaming a subscript element used to change only the range's element
// list: a constant's value for it was orphaned (the new name silently
// defaulted to 0), and Var[Old] and its override equations broke.
const model = () => ({
  subscriptRanges: [
    { id: 'r', name: 'Region', elements: ['East', 'West'] },
    // A second range with an element of the same name — must be left alone.
    { id: 'p', name: 'Product', elements: ['West', 'Gadget'] },
  ],
  stocks: [{ id: 'pop', name: 'Population', units: 'people', initialEquation: '10', subscripts: ['r'], exceptEquations: { West: '20' } }],
  flows: [{ id: 'b', name: 'Births', units: 'people/year', equation: 'Population * rate', destStockId: 'pop', subscripts: ['r'], exceptEquations: { West: 'Population * 0.5 + sales[West, West]' } }],
  auxiliaries: [
    { id: 'e', name: 'West pop', equation: 'Population[West]' },
    { id: 's', name: 'sales', equation: '1', subscripts: ['r', 'p'] },
  ],
  constants: [
    { id: 'rate', name: 'rate', subscripts: ['r'], value: { East: 0.1, West: 0.2 } },
    { id: 'mix', name: 'mix', subscripts: ['r', 'p'], value: { 'East|West': 1, 'West|West': 2, 'West|Gadget': 3, 'East|Gadget': 4 } },
  ],
  experimentDefaults: { stopTime: 3, dt: 1, hiddenSliderParams: ['rate::West', 'mix::West|West'] },
});

describe('renameSubscriptElement', () => {
  test('carries the rename through values, overrides, references and hidden sliders', () => {
    const { model: m, changes } = renameSubscriptElement(model(), 'r', 'West', 'North');
    expect(m.subscriptRanges[0].elements).toEqual(['East', 'North']);
    expect(m.constants[0].value).toEqual({ East: 0.1, North: 0.2 });
    expect(m.stocks[0].exceptEquations).toEqual({ North: '20' });
    expect(m.auxiliaries[0].equation).toBe('Population[North]');
    expect(m.experimentDefaults.hiddenSliderParams).toEqual(['rate::North', 'mix::North|West']);
    expect(changes.values).toBe(3);
    expect(validateModel(m).errors).toEqual([]);
  });

  test('only the position that belongs to the range is renamed', () => {
    const { model: m } = renameSubscriptElement(model(), 'r', 'West', 'North');
    // sales is [Region, Product]: the first West is a Region, the second a Product.
    expect(m.flows[0].exceptEquations).toEqual({ North: 'Population * 0.5 + sales[North, West]' });
    expect(m.constants[1].value).toEqual({ 'East|West': 1, 'North|West': 2, 'North|Gadget': 3, 'East|Gadget': 4 });
    expect(m.subscriptRanges[1].elements).toEqual(['West', 'Gadget']);
  });

  test('the model runs exactly as before', () => {
    const before = buildModel(model()).run().timeSeries.pop;
    const after = buildModel(renameSubscriptElement(model(), 'r', 'West', 'North').model).run().timeSeries.pop;
    expect(after.map(row => [row.East, row.North])).toEqual(before.map(row => [row.East, row.West]));
  });

  test('a name that needs quotes is quoted in equations', () => {
    const { model: m } = renameSubscriptElement(model(), 'r', 'West', 'North West');
    expect(m.auxiliaries[0].equation).toBe('Population["North West"]');
    expect(validateModel(m).errors).toEqual([]);
  });

  test('refuses a duplicate, an unusable name, an unknown element', () => {
    expect(() => renameSubscriptElement(model(), 'r', 'West', 'East')).toThrow(/already an element/);
    expect(() => renameSubscriptElement(model(), 'r', 'West', 'a|b')).toThrow(SubscriptElementError);
    expect(() => renameSubscriptElement(model(), 'r', 'Nowhere', 'X')).toThrow(/not an element/);
    expect(elementNameProblem({ elements: [] }, ' padded')).toMatch(/space/);
  });
});

describe('override keys outside the model', () => {
  test('scenario overrides and published exposed parameters are renamed', () => {
    expect(renameOverrideKeys({ 'rate::West': 0.3, 'rate::East': 1, 'mix::West|West': 5, other: 2 }, model(), 'r', 'West', 'North'))
      .toEqual({ 'rate::North': 0.3, 'rate::East': 1, 'mix::North|West': 5, other: 2 });
    expect(renameOverrideKeyList(['rate::West', 'rate'], model(), 'r', 'West', 'North')).toEqual(['rate::North', 'rate']);
  });
});

describe('removing an element', () => {
  test('the plan names the equations that use it and what goes with it', () => {
    const plan = planSubscriptElementRemoval(model(), 'r', 'West');
    expect(plan.references.map(r => r.name).sort()).toEqual(['Births', 'West pop']);
    expect(plan.values).toBe(3);
    expect(plan.overrides).toBe(2);
  });

  test('removes it with its values, overrides and hidden-slider keys; references are left to fix', () => {
    const m = removeSubscriptElement(model(), 'r', 'West');
    expect(m.subscriptRanges[0].elements).toEqual(['East']);
    expect(m.constants[0].value).toEqual({ East: 0.1 });
    expect(m.constants[1].value).toEqual({ 'East|West': 1, 'East|Gadget': 4 });
    expect(m.flows[0].exceptEquations).toEqual({});
    expect(m.experimentDefaults.hiddenSliderParams).toEqual([]);
    expect(validateModel(m).errors.some(e => e.includes("'West pop'"))).toBe(true);
  });
});

describe('findSubscriptIndexSpans', () => {
  test('finds each index with its variable and position, and nothing else', () => {
    const spans = findSubscriptIndexSpans('West + sales[West, Gadget] * Population[East]');
    expect(spans.map(s => `${s.varName}:${s.position}:${s.value}`)).toEqual(['sales:0:West', 'sales:1:Gadget', 'Population:0:East']);
  });
});
