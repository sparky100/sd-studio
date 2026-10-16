import { describe, test, expect, beforeEach } from 'vitest';
import { normalizeModelVars, diffModels, guessesToAssumptions, quickTestRun, loadChat, saveChat, chatStorageKey } from '../../src/ui/ai-designer/describeHelpers.js';

const base = () => ({
  name: 'm', stocks: [{ id: 's1', name: 'pop', units: 'people', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'births', units: 'people/year', equation: 'pop * rate', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [{ id: 'a1', name: 'pressure', equation: 'pop / 100' }],
  constants: [{ id: 'c1', name: 'rate', value: 0.1 }],
  tableFunctions: [], subscriptRanges: [], subModels: [], causalLinks: [],
  experimentDefaults: { startTime: 0, stopTime: 5, dt: 1, integrationMethod: 'euler' },
});

describe('normalizeModelVars', () => {
  test('fixes prefixed references in equations and per-element overrides', () => {
    const m = base();
    m.flows[0].equation = 'stock_pop * const_rate';
    m.auxiliaries[0].exceptEquations = { East: 'const_rate * 2' };
    normalizeModelVars(m);
    expect(m.flows[0].equation).toBe('pop * rate');
    expect(m.auxiliaries[0].exceptEquations.East).toBe('rate * 2');
  });
});

describe('diffModels', () => {
  test('reports added, changed and removed across every kind, matching by id then name', () => {
    const cur = base();
    const next = base();
    next.flows[0].equation = 'pop * rate * 2';
    next.auxiliaries = [{ id: 'aX', name: 'pressure', equation: 'pop / 100' }]; // same name, new id → unchanged
    next.constants = [];
    next.tableFunctions = [{ id: 't1', name: 'curve', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }];
    next.subscriptRanges = [{ id: 'r', name: 'Region', elements: ['A', 'B'] }];
    const { kinds, totals } = diffModels(cur, next);
    const k = key => kinds.find(x => x.key === key);
    expect(k('flows').changed).toEqual([{ name: 'births', what: ['equation'] }]);
    expect(k('auxiliaries').unchanged).toBe(1);
    expect(k('constants').removed).toEqual(['rate']);
    expect(k('tableFunctions').added).toEqual(['curve']);
    expect(k('subscriptRanges').added).toEqual(['Region']);
    expect(totals).toEqual({ added: 2, changed: 1, removed: 1 });
  });

  test('against an empty current model everything is added', () => {
    expect(diffModels({}, base()).totals).toEqual({ added: 4, changed: 0, removed: 0 });
  });
});

describe('guessesToAssumptions', () => {
  test('turns each non-empty guess into an uncontested assumption with its own id', () => {
    const out = guessesToAssumptions(['birth rate 10%', ' ', 'units are people']);
    expect(out.map(a => a.text)).toEqual(['birth rate 10%', 'units are people']);
    expect(new Set(out.map(a => a.id)).size).toBe(2);
    expect(out[0]).toMatchObject({ contested: false, confidence: 0.5 });
  });
});

describe('quickTestRun', () => {
  test('ok when the model runs cleanly', () => {
    expect(quickTestRun(base()).status).toBe('ok');
  });

  test('flags a stock that goes negative', () => {
    const m = base();
    m.flows[0] = { ...m.flows[0], equation: 'pop * 2', sourceStockId: 's1', destStockId: null };
    const run = quickTestRun(m);
    expect(run.status).toBe('issues');
    expect(run.issues[0]).toMatch(/pop goes negative at t=/);
  });

  test('reports a model that stops with an engine error, with the engine’s own explanation', () => {
    const m = base();
    m.auxiliaries[0].equation = 'pop / 0';
    const run = quickTestRun(m);
    expect(run.status).toBe('failed');
    expect(run.message).toMatch(/didn't run: Division by zero/);
  });

  test('skips models with too many steps', () => {
    const m = base();
    m.experimentDefaults = { startTime: 0, stopTime: 1e6, dt: 0.01 };
    expect(quickTestRun(m).status).toBe('skipped');
  });
});

describe('chat persistence', () => {
  beforeEach(() => localStorage.clear());
  test('saves per model and loads it back; an empty chat removes the entry', () => {
    saveChat('m1', [{ role: 'user', content: 'hi' }]);
    expect(loadChat('m1')).toEqual([{ role: 'user', content: 'hi' }]);
    expect(loadChat('m2')).toEqual([]);
    saveChat('m1', []);
    expect(localStorage.getItem(chatStorageKey('m1'))).toBeNull();
  });
});
