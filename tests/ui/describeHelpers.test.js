import { describe, test, expect, beforeEach } from 'vitest';
import { normalizeModelVars, diffModels, prepareEffectiveProposal, guessesToAssumptions, quickTestRun, loadChat, saveChat, chatStorageKey } from '../../src/ui/ai-designer/describeHelpers.js';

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
    next.auxiliaries = [{ id: 'aX', name: 'pressure', equation: 'pop / 100' }]; // same name, new id → show id change
    next.constants = [];
    next.tableFunctions = [{ id: 't1', name: 'curve', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }];
    next.subscriptRanges = [{ id: 'r', name: 'Region', elements: ['A', 'B'] }];
    const { kinds, totals } = diffModels(cur, next);
    const k = key => kinds.find(x => x.key === key);
    expect(k('flows').changed).toEqual([{ name: 'births', what: ['equation'] }]);
    expect(k('auxiliaries').changed).toEqual([{ name: 'pressure', what: ['id'] }]);
    expect(k('constants').removed).toEqual(['rate']);
    expect(k('tableFunctions').added).toEqual(['curve']);
    expect(k('subscriptRanges').added).toEqual(['Region']);
    expect(totals).toEqual({ added: 2, changed: 2, removed: 1 });
  });

  test('reports material fields not in the old whitelist and model settings', () => {
    const cur = base(); const next = base();
    next.flows[0] = { ...next.flows[0], description: 'Review rate', subModelId: 'sm1', port: 'out' };
    next.constants[0] = { ...next.constants[0], min: 0, max: 1 };
    next.subModels = [{ id: 'sm1', name: 'Operations', description: 'Core processes' }];
    next.experimentDefaults = { ...next.experimentDefaults, dt: 0.5 };
    const diff = diffModels(cur, next);
    expect(diff.kinds.find(k => k.key === 'flows').changed[0].what).toEqual(['description', 'sub-model', 'port']);
    expect(diff.kinds.find(k => k.key === 'constants').changed[0].what).toEqual(['min', 'max']);
    expect(diff.kinds.find(k => k.key === 'subModels').added).toEqual(['Operations']);
    expect(diff.modelChanges).toContain('experimentDefaults');
  });

  test('reports model-level changes and causal links', () => {
    const a = base(), b = base();
    b.causalLinks = [{ id: 'l1', fromId: 's1', toId: 'f1', polarity: '+' }];
    b.description = 'A different system';
    const diff = diffModels(a, b);
    expect(diff.kinds.find(k => k.key === 'causalLinks').added).toEqual(['l1']);
    expect(diff.modelChanges).toContain('description');
  });

  test('against an empty current model everything is added', () => {
    expect(diffModels({}, base()).totals).toEqual({ added: 4, changed: 0, removed: 0 });
  });
});

describe('prepareEffectiveProposal', () => {
  test('protects curated metadata and returns an effective model without guesses', () => {
    const source = base();
    source.evidence = [{ id: 'ev1', description: 'Actual source' }];
    source.outputGroups = [{ id: 'g1', name: 'Key results', variableIds: ['s1'] }];
    const candidate = { ...base(), evidence: [], outputGroups: [], parameterGuesses: ['rate estimated'] };
    const effective = prepareEffectiveProposal(candidate, source);
    expect(effective.evidence).toEqual(source.evidence);
    expect(effective.outputGroups).toEqual(source.outputGroups);
    expect(effective.parameterGuesses).toBeUndefined();
    expect(diffModels(source, effective).kinds.find(k => k.key === 'evidence').unchanged).toBe(1);
  });

  test('causal-link backfill is already included in the reviewed proposal', () => {
    const source = base();
    const candidate = base();
    const effective = prepareEffectiveProposal(candidate, source);
    expect(effective.causalLinks.some(link => link.fromId === 's1' && link.toId === 'f1')).toBe(true);
    expect(diffModels(source, effective).kinds.find(k => k.key === 'causalLinks').added.length).toBeGreaterThan(0);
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
