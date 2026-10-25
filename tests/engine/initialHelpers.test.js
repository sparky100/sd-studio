import { describe, test, expect } from 'vitest';
import { validateModel } from '../../src/engine/validator.js';
import { buildModel } from '../../src/engine/index.js';

function chainModel(overrides = {}) {
  return {
    name: 'Initial helper chain',
    description: '',
    stocks: [{ id: 's', name: 'Stock', units: 'u', initialEquation: 'opening' }],
    flows: [],
    auxiliaries: [
      { id: 'a1', name: 'opening', units: 'u', equation: 'base * uplift' },
    ],
    constants: [
      { id: 'c1', name: 'base', units: 'u', value: 5 },
      { id: 'c2', name: 'uplift', units: '1', value: 2 },
    ],
    tableFunctions: [], causalLinks: [], subModels: [], referenceModes: [], evidence: [], assumptions: [], backingLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { startTime: 0, stopTime: 1, dt: 0.5, savePer: 0.5, integrationMethod: 'euler', outputVariables: ['s'] },
    ...overrides,
  };
}

function table() {
  return { id: 'tf', name: 'curve', inputVariableId: null, outputUnits: 'u', interpolation: 'linear', extrapolation: 'clamp', xyData: [{ x: 0, y: 0 }, { x: 10, y: 100 }, { x: 100, y: 1000 }] };
}

describe('named scalar helpers in stock starting values', () => {
  test('a chain of constants and a LOOKUP step is evaluated at t0', () => {
    const m = chainModel({
      auxiliaries: [
        { id: 'a1', name: 'stage1', units: 'u', equation: 'base * 2' },
        { id: 'a2', name: 'stage2', units: 'u', equation: 'LOOKUP(curve, stage1)' },
        { id: 'a3', name: 'stage3', units: 'u', equation: 'stage2 + base' },
      ],
      stocks: [{ id: 's', name: 'Stock', units: 'u', initialEquation: 'stage3' }],
      tableFunctions: [table()],
    });
    expect(validateModel(m).errors).toEqual([]);
    const result = buildModel(m).run();
    expect(result.timeSeries.s[0]).toBe(105);
  });

  test('a helper that depends on a stock is still refused', () => {
    const m = chainModel({
      auxiliaries: [{ id: 'a1', name: 'opening', units: 'u', equation: 'Stock * 2' }],
    });
    expect(validateModel(m).errors.some(e => /initial value can't use auxiliary 'opening'/.test(e))).toBe(true);
  });
});

describe('per-element helpers in stock starting values', () => {
  const segmented = (aux = [], overrides = {}) => chainModel({
    subscriptRanges: [{ id: 'r', name: 'Region', elements: ['East', 'West'] }],
    stocks: [{ id: 's', name: 'Stock', units: 'u', initialEquation: 'opening', subscripts: ['r'] }],
    constants: [
      { id: 'c1', name: 'base', units: 'u', value: { East: 10, West: 20 }, subscripts: ['r'] },
      { id: 'c2', name: 'uplift', units: '1', value: 2 },
    ],
    auxiliaries: aux,
    ...overrides,
  });

  test('evaluates each element, and a helper can use another helper', () => {
    const m = segmented([
      { id: 'a1', name: 'opening', units: 'u', equation: 'base * uplift', subscripts: ['r'] },
      { id: 'a2', name: 'opening2', units: 'u', equation: 'opening + base', subscripts: ['r'] },
    ]);
    m.stocks[0].initialEquation = 'opening2';
    expect(validateModel(m).errors).toEqual([]);
    const result = buildModel(m).run();
    expect(result.timeSeries.s[0]).toEqual({ East: 30, West: 60 });
  });

  test('a per-element helper can use LOOKUP', () => {
    const m = segmented([
      { id: 'a1', name: 'opening', units: 'u', equation: 'LOOKUP(curve, base)', subscripts: ['r'] },
    ], { tableFunctions: [table()] });
    expect(validateModel(m).errors).toEqual([]);
    const result = buildModel(m).run();
    expect(result.timeSeries.s[0]).toEqual({ East: 100, West: 200 });
  });

  test('a per-element override that reaches a stock makes the helper ineligible', () => {
    const m = segmented([
      { id: 'a1', name: 'opening', units: 'u', equation: 'base', subscripts: ['r'], exceptEquations: { East: 'Stock * 2' } },
    ]);
    const errors = validateModel(m).errors;
    expect(errors.some(e => /can't use subscripted auxiliary 'opening'/.test(e))).toBe(true);
  });

  test('a subscripted helper using SMOOTH is refused', () => {
    const m = segmented([
      { id: 'a1', name: 'opening', units: 'u', equation: 'SMOOTH(base, 1)', subscripts: ['r'] },
    ]);
    expect(validateModel(m).errors.some(e => /can't use subscripted auxiliary 'opening'/.test(e))).toBe(true);
  });
});
