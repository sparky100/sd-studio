// Phase 6: AI proposal reliability contracts.
//
// These tests are intentionally provider-free and deterministic. They protect
// the boundary between untrusted AI-generated model JSON and the accepted
// model. Live AI response quality is tracked separately in Phase 5.
import { describe, expect, test } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import {
  diffModels, normalizeModelVars, parseModelJson,
  prepareEffectiveProposal, quickTestRun,
} from '../../src/ui/ai-designer/describeHelpers.js';

const model = () => ({
  name: 'Population',
  stocks: [{ id: 's1', name: 'Population', units: 'people', initialEquation: '100', nonNegative: true, subModelId: 'sm1', port: 'output' }],
  flows: [{ id: 'f1', name: 'births', units: 'people/year', equation: 'Population * birth_fraction', sourceStockId: null, destStockId: 's1', biflow: false, subModelId: 'sm1' }],
  auxiliaries: [],
  constants: [{ id: 'c1', name: 'birth_fraction', units: '1/year', value: 0.05, subModelId: 'sm1' }],
  tableFunctions: [],
  subscriptRanges: [],
  subModels: [{ id: 'sm1', name: 'Population dynamics' }],
  causalLinks: [{ id: 'interview-causal', fromId: 's1', toId: 'f1', polarity: '+' }],
  evidence: [{ id: 'ev1', type: 'data', description: 'Independent observation' }],
  assumptions: [{ id: 'as1', text: 'Birth fraction is provisional', contested: true }],
  backingLinks: [{ id: 'bk1', recordType: 'assumption', recordId: 'as1', targetType: 'causal_link', targetId: 'interview-causal' }],
  referenceModes: [{ id: 'rm1', variableId: 's1', description: 'Growing population' }],
  openQuestions: [{ id: 'oq1', text: 'What about mortality?' }],
  tests: [{ id: 't1', label: 'Initial population', kind: 'recorded', variableId: 's1', metric: 'at', time: 0, expected: 100, tolerance: 0.001, toleranceMode: 'absolute' }],
  outputGroups: [{ id: 'g1', name: 'Population', variableIds: ['s1'] }],
  loopNames: [{ id: 'ln1', name: 'Birth feedback' }],
  experimentDefaults: { startTime: 0, stopTime: 5, dt: 0.25, timeUnit: 'year', integrationMethod: 'euler', outputVariables: ['s1', 'f1'] },
});

describe('Phase 6: AI boundary regression contracts', () => {
  test('a normal Describe edit preserves curated records, sub-model registry and unchanged ports', () => {
    const source = model();
    const sourceSnapshot = structuredClone(source);
    const candidate = structuredClone(source);
    candidate.flows[0].equation = 'Population * birth_fraction * 2';
    for (const field of ['evidence', 'assumptions', 'backingLinks', 'referenceModes', 'openQuestions', 'tests', 'outputGroups', 'loopNames', 'subModels']) {
      candidate[field] = [];
    }
    delete candidate.stocks[0].port;
    candidate.parameterGuesses = ['Double births is hypothetical'];

    const proposal = prepareEffectiveProposal(candidate, source);
    expect(source).toEqual(sourceSnapshot); // Preview must not mutate the saved model.
    expect(candidate.parameterGuesses).toEqual(['Double births is hypothetical']);
    for (const field of ['evidence', 'assumptions', 'backingLinks', 'referenceModes', 'openQuestions', 'tests', 'outputGroups', 'loopNames', 'subModels']) {
      expect(proposal[field], field).toEqual(source[field]);
    }
    expect(proposal.stocks[0].port).toBe('output');
    expect(proposal.parameterGuesses).toBeUndefined();
    expect(proposal.flows[0].equation).toBe('Population * birth_fraction * 2');
    const changes = diffModels(source, proposal);
    expect(changes.kinds.find(item => item.key === 'flows').changed).toEqual([
      { name: 'births', what: ['equation'] },
    ]);
    expect(buildModel(proposal).validate().errors).toEqual([]);
    expect(quickTestRun(proposal).status).toBe('ok');
  });

  test('Interview handoff keeps elicited polarity, ID and backing, while accepting a new equation link', () => {
    const source = model();
    const candidate = structuredClone(source);
    candidate.causalLinks = [
      { id: 'AI-reversal', fromId: 's1', toId: 'f1', polarity: '-' },
      { id: 'AI-new', fromId: 'c1', toId: 'f1', polarity: '+' },
    ];
    candidate.backingLinks = [];
    const proposal = prepareEffectiveProposal(candidate, source, { preserveInterviewLinks: true });
    expect(proposal.causalLinks.filter(edge => edge.fromId === 's1' && edge.toId === 'f1')).toEqual(source.causalLinks);
    expect(proposal.causalLinks.some(edge => edge.id === 'AI-reversal')).toBe(false);
    expect(proposal.causalLinks).toEqual(expect.arrayContaining([{ id: 'AI-new', fromId: 'c1', toId: 'f1', polarity: '+' }]));
    expect(proposal.backingLinks).toEqual(source.backingLinks);
  });

  test('a valid new AI edit cannot hide an invalid equation behind a successful preview', () => {
    const source = model();
    const proposed = structuredClone(source);
    proposed.flows[0].equation = 'Population * missing_parameter';
    const proposal = prepareEffectiveProposal(proposed, source);
    expect(buildModel(source).validate().errors).toEqual([]);
    expect(buildModel(proposal).validate().errors.length).toBeGreaterThan(0);
    expect(quickTestRun(proposal).status).toBe('failed');
    expect(source.flows[0].equation).toBe('Population * birth_fraction');
  });

  test('invalid JSON fails closed and remains separate from source state', () => {
    const source = model();
    const snapshot = JSON.stringify(source);
    expect(() => parseModelJson('Here is the JSON: {"stocks": [}')).toThrow(SyntaxError);
    expect(JSON.stringify(source)).toBe(snapshot);
  });

  test('prefix repair is deterministic and only rewrites equation references', () => {
    const source = model();
    const candidate = structuredClone(source);
    candidate.flows[0].equation = 'stock_Population * const_birth_fraction';
    normalizeModelVars(candidate);
    expect(candidate.flows[0].equation).toBe('Population * birth_fraction');
    const once = structuredClone(candidate);
    normalizeModelVars(candidate);
    expect(candidate).toEqual(once);
    expect(source.flows[0].equation).toBe('Population * birth_fraction');
  });

  test('negative, nonfinite or reversed simulation horizons are rejected before running', () => {
    for (const experimentDefaults of [
      { startTime: 5, stopTime: 0, dt: 0.25 },
      { startTime: 0, stopTime: 5, dt: 0 },
      { startTime: 0, stopTime: 5, dt: -0.1 },
      { startTime: 0, stopTime: 5, dt: Number.NaN },
      { startTime: 0, stopTime: Number.POSITIVE_INFINITY, dt: 0.25 },
    ]) {
      const candidate = model();
      candidate.experimentDefaults = experimentDefaults;
      expect(quickTestRun(candidate).status).toBe('failed');
    }
  });
});
