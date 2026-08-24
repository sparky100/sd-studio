import { describe, test, expect } from 'vitest';
import { extremeValueFor, buildExtremeConditionsRuns, analyzeExtremeConditionsResults } from '../../src/engine/extremeConditions.js';
import { listOverridableVariables } from '../../src/engine/applyOverrides.js';
import { runBatch } from '../../src/engine/batchRun.js';

const CONFIG = { stopTime: 4, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: [] };

describe('extremeValueFor', () => {
  test('uses the constant\'s own saved max when set', () => {
    expect(extremeValueFor(5, 200)).toBe(200);
  });

  test('falls back to 10x the current value when no max is saved', () => {
    expect(extremeValueFor(5, null)).toBe(50);
    expect(extremeValueFor(-3, undefined)).toBe(-30);
  });

  test('a zero-valued constant with no max falls back to 1, not 0 (10x zero is meaningless)', () => {
    expect(extremeValueFor(0, null)).toBe(1);
  });

  test('a non-finite max is ignored, same as no max', () => {
    expect(extremeValueFor(5, NaN)).toBe(50);
    expect(extremeValueFor(5, Infinity)).toBe(50);
  });
});

function twoConstantModel() {
  return {
    stocks: [{ id: 's1', name: 'Stock', units: '', initialEquation: '10' }],
    flows: [{ id: 'f1', name: 'Inflow', units: '', equation: 'rate', sourceStockId: null, destStockId: 's1', biflow: false }],
    auxiliaries: [{ id: 'rate', name: 'rate', units: '', equation: 'a + b' }],
    constants: [
      { id: 'a', name: 'a', units: '', value: 5, min: null, max: null },
      { id: 'b', name: 'b', units: '', value: 2, min: null, max: 100 },
    ],
    tableFunctions: [], causalLinks: [], goals: [], evidence: [], backingLinks: [], referenceModes: [],
    subscriptRanges: [],
    experimentDefaults: {},
  };
}

describe('buildExtremeConditionsRuns', () => {
  test('builds two runs (zero, extreme) per selected constant, in order', () => {
    const model = twoConstantModel();
    const variables = listOverridableVariables(model).filter(v => v.kind === 'constant');
    const { runs, cases } = buildExtremeConditionsRuns(model, CONFIG, variables);

    expect(runs.length).toBe(4);
    expect(cases.length).toBe(4);
    expect(cases.map(c => `${c.variableId}:${c.edge}`)).toEqual(['a:zero', 'a:extreme', 'b:zero', 'b:extreme']);
  });

  test('the extreme case for a constant with a saved max uses that max, not 10x', () => {
    const model = twoConstantModel();
    const variables = listOverridableVariables(model).filter(v => v.kind === 'constant');
    const { cases } = buildExtremeConditionsRuns(model, CONFIG, variables);
    const bExtreme = cases.find(c => c.variableId === 'b' && c.edge === 'extreme');
    expect(bExtreme.value).toBe(100); // b's saved max, not 2*10=20
    const aExtreme = cases.find(c => c.variableId === 'a' && c.edge === 'extreme');
    expect(aExtreme.value).toBe(50); // a has no max -> 10x its value of 5
  });

  test('each run\'s model actually carries the overridden constant value', () => {
    const model = twoConstantModel();
    const variables = listOverridableVariables(model).filter(v => v.kind === 'constant');
    const { runs } = buildExtremeConditionsRuns(model, CONFIG, variables);
    const aZeroRun = runs[0];
    expect(aZeroRun.modelJson.constants.find(c => c.id === 'a').value).toBe(0);
    expect(aZeroRun.modelJson.constants.find(c => c.id === 'b').value).toBe(2); // untouched
  });
});

describe('analyzeExtremeConditionsResults — end to end via runBatch', () => {
  test('a healthy reference-style model completes every case cleanly, no false alarms', () => {
    const model = twoConstantModel();
    const variables = listOverridableVariables(model).filter(v => v.kind === 'constant');
    const { runs, cases } = buildExtremeConditionsRuns(model, CONFIG, variables);
    const runResults = runBatch(runs);
    const analyzed = analyzeExtremeConditionsResults(cases, runResults);

    expect(analyzed.length).toBe(4);
    for (const c of analyzed) {
      expect(c.error).toBeNull();
      expect(c.nonFinite).toBe(false);
      expect(c.nonNegativeViolation).toBe(false);
    }
  });

  // Plan acceptance test, quoted verbatim: "battery on a model with a
  // division-by-a-constant flags the zero case as an error, not a crash of
  // the whole battery."
  test('a division-by-a-constant model flags the zero case as an error, without crashing the other cases', () => {
    const model = {
      stocks: [],
      flows: [],
      auxiliaries: [{ id: 'y', name: 'y', units: '', equation: '10 / k' }],
      constants: [{ id: 'k', name: 'k', units: '', value: 2, min: null, max: null }],
      tableFunctions: [], causalLinks: [], goals: [], evidence: [], backingLinks: [], referenceModes: [],
      subscriptRanges: [],
      experimentDefaults: {},
    };
    const config = { ...CONFIG, outputVariables: ['y'] };
    const variables = listOverridableVariables(model).filter(v => v.kind === 'constant');
    const { runs, cases } = buildExtremeConditionsRuns(model, config, variables);
    const runResults = runBatch(runs);
    const analyzed = analyzeExtremeConditionsResults(cases, runResults);

    const zeroCase = analyzed.find(c => c.edge === 'zero');
    const extremeCase = analyzed.find(c => c.edge === 'extreme');
    expect(zeroCase.error).toBeTruthy();
    expect(zeroCase.error).toMatch(/division/i);
    // The whole battery didn't crash: the other case still ran and reports cleanly.
    expect(extremeCase.error).toBeNull();
    expect(extremeCase.nonFinite).toBe(false);
  });

  test('a nonNegative stock pushed to its floor by an extreme override is flagged', () => {
    const model = {
      stocks: [{ id: 's1', name: 'Stock', units: '', initialEquation: '10', nonNegative: true }],
      flows: [{ id: 'f1', name: 'Outflow', units: '', equation: 'rate', sourceStockId: 's1', destStockId: null, biflow: false }],
      auxiliaries: [],
      constants: [{ id: 'rate', name: 'rate', units: '', value: 1, min: null, max: null }],
      tableFunctions: [], causalLinks: [], goals: [], evidence: [], backingLinks: [], referenceModes: [],
      subscriptRanges: [],
      experimentDefaults: {},
    };
    // dt=2 so the extreme case's single-step outflow demand (rate * dt =
    // 10 * 2 = 20) exceeds the stock's initial 10 within one step — the
    // engine's non-negative outflow constraint only fires when the
    // *projected* stock would go strictly negative, so an exact drain to 0
    // (e.g. dt=1 here) wouldn't trigger it.
    const config = { ...CONFIG, dt: 2, stopTime: 20, outputVariables: ['s1'] };
    const variables = listOverridableVariables(model).filter(v => v.kind === 'constant');
    const { runs, cases } = buildExtremeConditionsRuns(model, config, variables);
    const runResults = runBatch(runs);
    const analyzed = analyzeExtremeConditionsResults(cases, runResults);

    // rate forced to 10x (extreme) drains the stock to its nonNegative floor well before stopTime=20.
    const extremeCase = analyzed.find(c => c.edge === 'extreme');
    expect(extremeCase.error).toBeNull();
    expect(extremeCase.nonNegativeViolation).toBe(true);
    // rate forced to 0 never drains anything.
    const zeroCase = analyzed.find(c => c.edge === 'zero');
    expect(zeroCase.nonNegativeViolation).toBe(false);
  });

  test('a missing run result (defensive) is reported as an error, not a thrown exception', () => {
    const cases = [{ variableId: 'a', variableName: 'A', edge: 'zero', value: 0, label: 'A = 0 (zero)' }];
    const analyzed = analyzeExtremeConditionsResults(cases, []);
    expect(analyzed[0].error).toBeTruthy();
    expect(analyzed[0].nonFinite).toBe(false);
  });
});
