import { describe, test, expect } from 'vitest';
import { parseEquation, evaluateEquation, getReferencedVariables } from '../../src/engine/equations.js';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';

describe('equations.js — IndexedVar (Var[Element] syntax)', () => {
  test('parses Var[Element] as an IndexedVar node', () => {
    const r = parseEquation('Sales[East]', new Set(['Sales']));
    expect(r.ok).toBe(true);
    expect(r.ast).toEqual({ type: 'IndexedVar', name: 'Sales', index: 'East' });
  });

  test('rejects an indexed reference to an undeclared variable', () => {
    const r = parseEquation('Ghost[East]', new Set());
    expect(r.ok).toBe(false);
  });

  test('evaluates by looking up scope.__arrays[name][index]', () => {
    const r = parseEquation('Sales[East]', new Set(['Sales']));
    const value = evaluateEquation(r.ast, { __arrays: { Sales: { East: 42, West: 7 } } });
    expect(value).toBe(42);
  });

  test('throws a descriptive error for a missing element', () => {
    const r = parseEquation('Sales[North]', new Set(['Sales']));
    expect(() => evaluateEquation(r.ast, { __arrays: { Sales: { East: 42 } } })).toThrow(/North/);
  });

  test('throws a descriptive error when the name is not a subscripted variable at all', () => {
    const r = parseEquation('Sales[East]', new Set(['Sales']));
    expect(() => evaluateEquation(r.ast, { __arrays: {} })).toThrow(/isn't a subscripted variable/);
  });

  test('getReferencedVariables includes the array name for dependency tracking', () => {
    const r = parseEquation('Sales[East] + 1', new Set(['Sales']));
    expect(getReferencedVariables(r.ast)).toEqual(new Set(['Sales']));
  });

  test('an indexed reference can combine with arithmetic and other variables', () => {
    const r = parseEquation('Sales[East] * factor', new Set(['Sales', 'factor']));
    expect(r.ok).toBe(true);
    const value = evaluateEquation(r.ast, { __arrays: { Sales: { East: 10 } }, factor: 2 });
    expect(value).toBe(20);
  });
});

// ── End-to-end: a subscripted stock behaves like N independent scalar stocks ──

function elementNames(prefix, n) { return Array.from({ length: n }, (_, i) => `${prefix}${i}`); }

function scalarStocksModel(elements, growthRate) {
  const stocks = elements.map(e => ({ id: `s_${e}`, name: `Stock_${e}`, units: '', initialEquation: '10', nonNegative: false }));
  const flows = elements.map(e => ({ id: `f_${e}`, name: `Growth_${e}`, units: '', equation: `${growthRate} * Stock_${e}`, sourceStockId: null, destStockId: `s_${e}`, biflow: false }));
  return { stocks, flows, auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [] };
}

function subscriptedStockModel(elements, growthRate) {
  return {
    subscriptRanges: [{ id: 'region', name: 'Region', elements }],
    stocks: [{ id: 's1', name: 'Stock', units: '', initialEquation: '10', nonNegative: false, subscript: 'region' }],
    flows: [{ id: 'f1', name: 'Growth', units: '', equation: `${growthRate} * Stock`, sourceStockId: null, destStockId: 's1', biflow: false, subscript: 'region' }],
    auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
  };
}

describe('Subscripted stock/flow — matches N independent scalar stocks', () => {
  const elements = elementNames('E', 3);
  const config = { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false };

  test('a 3-element subscripted stock produces the same trajectory as 3 independent scalar stocks', () => {
    const scalarEngine = buildModel(scalarStocksModel(elements, 0.1), { ...config, outputVariables: elements.map(e => `s_${e}`) });
    const scalarResult = scalarEngine.run();

    const arrayEngine = buildModel(subscriptedStockModel(elements, 0.1), { ...config, outputVariables: ['s1'] });
    const arrayResult = arrayEngine.run();

    for (const e of elements) {
      const scalarSeries = scalarResult.timeSeries[`s_${e}`];
      const arraySeries = arrayResult.timeSeries['s1'].map(step => step[e]);
      expect(arraySeries).toHaveLength(scalarSeries.length);
      for (let i = 0; i < scalarSeries.length; i++) {
        expect(arraySeries[i]).toBeCloseTo(scalarSeries[i], 10);
      }
    }
  });

  test('elements evolve independently — different per-element initial values via a subscripted constant', () => {
    const model = {
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
      stocks: [{ id: 's1', name: 'Stock', units: '', initialEquation: 'InitVal', nonNegative: false, subscript: 'region' }],
      flows: [],
      auxiliaries: [],
      constants: [{ id: 'c1', name: 'InitVal', units: '', value: { East: 100, West: 200 }, subscript: 'region' }],
      tableFunctions: [], causalLinks: [], goals: [],
    };
    const engine = buildModel(model, { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] });
    const result = engine.run();
    expect(result.timeSeries['s1'][0]).toEqual({ East: 100, West: 200 });
  });

  test('cross-element reference via bracket syntax pulls a specific element regardless of context', () => {
    const model = {
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
      stocks: [{ id: 's1', name: 'Stock', units: '', initialEquation: '10', nonNegative: false, subscript: 'region' }],
      flows: [{ id: 'f1', name: 'Growth', units: '', equation: '0', sourceStockId: null, destStockId: 's1', biflow: false, subscript: 'region' }],
      auxiliaries: [{ id: 'a1', name: 'EastRef', units: '', equation: 'Stock[East]' }], // scalar aux referencing one array element
      constants: [], tableFunctions: [], causalLinks: [], goals: [],
    };
    const engine = buildModel(model, { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['a1'] });
    const result = engine.run();
    expect(result.timeSeries['a1'][0]).toBe(10);
  });
});

describe('validateModel — subscript checks', () => {
  function baseArrayModel() {
    return {
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
      stocks: [{ id: 's1', name: 'Stock', units: 'u', initialEquation: '10', nonNegative: false, subscript: 'region' }],
      flows: [{ id: 'f1', name: 'Growth', units: 'u/t', equation: '0.1 * Stock', sourceStockId: null, destStockId: 's1', biflow: false, subscript: 'region' }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], goals: [],
      experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false },
    };
  }

  test('a well-formed subscripted model has no subscript-related errors', () => {
    const { errors } = validateModel(baseArrayModel());
    expect(errors).toEqual([]);
  });

  test('E7: a variable referencing an unknown subscript range is an error', () => {
    const m = baseArrayModel();
    m.stocks[0].subscript = 'nonexistent';
    const { errors } = validateModel(m);
    expect(errors.some(e => /unknown subscript range/.test(e))).toBe(true);
  });

  test('E8: a subscripted flow connected to a stock with a different range is an error', () => {
    const m = baseArrayModel();
    m.subscriptRanges.push({ id: 'product', name: 'Product', elements: ['A', 'B'] });
    m.flows[0].subscript = 'product'; // flow now in a different range than the stock it connects to
    const { errors } = validateModel(m);
    expect(errors.some(e => /does not share the same subscript range/.test(e))).toBe(true);
  });

  test('E9: Var[Element] with an element that does not exist in the range is an error', () => {
    const m = baseArrayModel();
    m.auxiliaries.push({ id: 'a1', name: 'Ref', units: '', equation: 'Stock[North]' });
    const { errors } = validateModel(m);
    expect(errors.some(e => /not an element of subscript range/.test(e))).toBe(true);
  });

  test('E10: a bare (unbracketed) reference to a subscripted variable from a scalar equation is an error', () => {
    const m = baseArrayModel();
    m.auxiliaries.push({ id: 'a1', name: 'Ref', units: '', equation: 'Stock' }); // scalar aux, no subscript
    const { errors } = validateModel(m);
    expect(errors.some(e => /must be referenced as 'Stock\[Element\]'/.test(e))).toBe(true);
  });

  test('E10 does not fire for a same-range bare reference (elementwise access is valid)', () => {
    const m = baseArrayModel();
    m.auxiliaries.push({ id: 'a1', name: 'Ref', units: '', equation: 'Stock', subscript: 'region' });
    const { errors } = validateModel(m);
    expect(errors.some(e => /must be referenced as/.test(e))).toBe(false);
  });

  test('E11: a table function with a subscripted input variable is an error', () => {
    const m = baseArrayModel();
    m.tableFunctions.push({ id: 'tf1', name: 'Lookup', inputVariableId: 's1', outputUnits: '', xyData: [{ x: 0, y: 0 }], interpolation: 'linear' });
    const { errors } = validateModel(m);
    expect(errors.some(e => /do not yet support subscripted inputs/.test(e))).toBe(true);
  });

  test('W5: duplicate elements within a subscript range produce a warning', () => {
    const m = baseArrayModel();
    m.subscriptRanges[0].elements = ['East', 'East', 'West'];
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /duplicate element/.test(w))).toBe(true);
  });

  test('W6: a subscripted constant missing a value for an element produces a warning', () => {
    const m = baseArrayModel();
    m.constants.push({ id: 'c1', name: 'InitVal', units: '', value: { East: 5 }, subscript: 'region' });
    const { warnings } = validateModel(m);
    expect(warnings.some(w => /no value set for element\(s\) West/.test(w))).toBe(true);
  });
});
