import { describe, test, expect } from 'vitest';
import { buildAIDesignerPrompt, buildPromptPackText } from '../../src/llm/prompts.js';

const EMPTY_ARRAYS_RULE = 'Always return "referenceModes", "evidence", "assumptions", and "backingLinks" as empty arrays';

describe('buildAIDesignerPrompt (in-app Describe tab, no options)', () => {
  test('still instructs the LLM to return backing data fields as empty arrays', () => {
    const p = buildAIDesignerPrompt('Model a bathtub', {}, []);
    expect(p).toContain(EMPTY_ARRAYS_RULE);
  });

  test('does not mention allowing evidence/assumptions to be populated', () => {
    const p = buildAIDesignerPrompt('Model a bathtub', {}, []);
    expect(p).not.toContain('You MAY populate "evidence"');
  });

  test('schema block keeps referenceModes/evidence/assumptions/backingLinks bare', () => {
    const p = buildAIDesignerPrompt('Model a bathtub', {}, []);
    expect(p).toContain('referenceModes: [], evidence: [], assumptions: [], backingLinks: [],');
  });
});

describe('Boolean & percent-display constants', () => {
  test('constants schema documents isBoolean and displayAsPercent', () => {
    const p = buildAIDesignerPrompt('Model a bathtub', {}, []);
    expect(p).toContain('constants: [{id, name, units, value, min, max, description, isBoolean, displayAsPercent, subModelId}]');
  });

  test('grammar rules explain how a boolean switch behaves in equations', () => {
    const p = buildAIDesignerPrompt('Model a bathtub', {}, []);
    expect(p).toContain('"isBoolean": true');
    expect(p).toContain('IF_THEN_ELSE(enable_advertising = 1');
    expect(p).toContain('"displayAsPercent": true');
  });

  test('the exported prompt pack inherits the same schema and grammar', () => {
    const p = buildPromptPackText();
    expect(p).toContain('isBoolean');
    expect(p).toContain('displayAsPercent');
    expect(p).toContain('on/off parameter');
  });
});

describe('buildPromptPackText (external LLM round-trip)', () => {
  test('does not instruct the LLM to always return backing data as empty arrays', () => {
    const p = buildPromptPackText();
    expect(p).not.toContain(EMPTY_ARRAYS_RULE);
  });

  test('allows evidence only with a genuine, non-fabricated source', () => {
    const p = buildPromptPackText();
    expect(p).toContain('You MAY populate "evidence" and "assumptions"');
    expect(p).toContain('NEVER fabricate a citation');
  });

  test('allows assumptions freely, without requiring a source', () => {
    const p = buildPromptPackText();
    expect(p).toContain('these need no source');
  });

  test('still requires referenceModes to stay empty', () => {
    const p = buildPromptPackText();
    expect(p).toContain('Always return "referenceModes" as an empty array');
  });

  test('schema block documents the real evidence/assumptions/backingLinks shapes', () => {
    const p = buildPromptPackText();
    expect(p).toContain("evidence: [{id, type: 'data'|'literature'|'expert_judgment'|'anecdote', description, source, strength, dateCaptured}]");
    expect(p).toContain('assumptions: [{id, text, contested, confidence}]');
    expect(p).toContain("backingLinks: [{id, recordType: 'evidence'|'assumption', recordId, targetType: 'stock'|'flow'|'variable'|'causal_link', targetId}]");
  });

  test('intro text warns the user to review sources before trusting them', () => {
    const p = buildPromptPackText();
    expect(p).toContain('review those fields');
  });
});

// ADR-024 — the LLM is told the subModels/subModelId schema and instructed
// to propose groupings for a complex model, matching the same schema/
// instruction on both the in-app prompt and the exported prompt pack (both
// built from buildAIDesignerPrompt, so one check per surface is enough to
// catch a drift between them).
describe('Sub-models (ADR-024)', () => {
  test('schema block documents subModels and each variable kind\'s subModelId', () => {
    const p = buildAIDesignerPrompt('Model a bathtub', {}, []);
    expect(p).toContain('subModels: [{id, name, color, headlineVariableId}]');
    expect(p).toContain('stocks: [{id, name, units, initialEquation, nonNegative, description, subModelId}]');
    expect(p).toContain('flows: [{id, name, units, equation, sourceStockId, destStockId, biflow, subModelId}]');
    expect(p).toContain('auxiliaries: [{id, name, units, equation, description, subModelId}]');
  });

  test('instructs the LLM to propose sub-model groupings for a complex model, and stay flat for a simple one', () => {
    const p = buildAIDesignerPrompt('Model a bathtub', {}, []);
    expect(p).toContain('more than 15-20 combined stocks/flows/auxiliaries/constants');
    expect(p).toContain('return "subModels" as an empty array');
  });

  test('the exported prompt pack carries the same sub-models schema and instruction', () => {
    const p = buildPromptPackText();
    expect(p).toContain('subModels: [{id, name, color, headlineVariableId}]');
    expect(p).toContain('more than 15-20 combined stocks/flows/auxiliaries/constants');
  });

  test('editing an existing model tells the LLM to preserve subModelId as-is unless asked to regroup', () => {
    const p = buildAIDesignerPrompt('Add a new flow', { stocks: [{ id: 's1', name: 'water' }], flows: [], auxiliaries: [], constants: [] }, []);
    expect(p).toContain('preserve it exactly as shown in "Current model" unless the user\'s request specifically asks you to regroup');
  });
});
