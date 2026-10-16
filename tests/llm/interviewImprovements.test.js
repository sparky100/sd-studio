import { describe, test, expect } from 'vitest';
import { matchDraftToExisting, remapDraftIds, dropDuplicateLinks, normalizeElementName } from '../../src/llm/interview/strategyInterface.js';
import { existingModelInstructions, roughNumbersInstructions } from '../../src/llm/interview/sharedInstructions.js';
import { STRATEGY_LIST } from '../../src/llm/interview/controller.js';
import { assistantTurnMessage, extractedNameLookup, buildFillEquationsPrompt, parseTurnJson } from '../../src/ui/interview-designer/interviewHelpers.js';

const model = {
  stocks: [{ id: 'S_POP', name: 'Population' }],
  flows: [], auxiliaries: [], constants: [{ id: 'C_RATE', name: 'birth_rate' }],
  causalLinks: [{ id: 'L0', fromId: 'C_RATE', toId: 'S_POP' }],
};

describe('promote does not duplicate what the model already has', () => {
  test('normalizeElementName treats case, spaces and underscores alike', () => {
    expect(normalizeElementName(' Birth Rate ')).toBe(normalizeElementName('birth_rate'));
  });

  test('matched elements are dropped from the draft and links attach to the existing ids', () => {
    const draft = {
      stocks: [{ id: 'd_pop', name: 'population' }, { id: 'd_food', name: 'food' }],
      flows: [], auxiliaries: [], constants: [{ id: 'd_rate', name: 'Birth Rate' }],
      causalLinks: [{ id: 'l1', fromId: 'd_rate', toId: 'd_pop' }, { id: 'l2', fromId: 'd_food', toId: 'd_pop' }],
      referenceModes: [], evidence: [], assumptions: [], backingLinks: [], openQuestions: [],
    };
    const { draft: rest, preMapped, matchedNames } = matchDraftToExisting(draft, model);
    expect(rest.stocks.map(s => s.name)).toEqual(['food']);
    expect(rest.constants).toEqual([]);
    expect(matchedNames.sort()).toEqual(['Birth Rate', 'population']);
    const remapped = remapDraftIds(rest, preMapped);
    const links = dropDuplicateLinks(remapped.causalLinks, model.causalLinks);
    expect(links).toHaveLength(1); // rate → pop already exists
    expect(links[0].toId).toBe('S_POP');
    expect(links[0].fromId).toBe(remapped.stocks[0].id);
  });
});

describe('interview prompts', () => {
  test('every strategy tells the AI what the model already has and asks for rough numbers at the end', () => {
    for (const s of STRATEGY_LIST) {
      const prompt = s.buildTurnPrompt({ transcript: [], existingModel: model }, 'hi');
      expect(prompt).toContain('Stocks: Population');
      expect(prompt).toContain('ROUGH NUMBERS');
    }
  });

  test('an empty model is described as empty', () => {
    expect(existingModelInstructions({})).toMatch(/empty/);
    expect(roughNumbersInstructions()).toMatch(/starting value/);
  });
});

describe('interview helpers', () => {
  test('assistantTurnMessage keeps the parts separate and a flat content for replay', () => {
    const m = assistantTurnMessage({ restatement: 'So prices rise.', question: 'Why?', rationale: 'to find the cause' });
    expect(m).toMatchObject({ role: 'assistant', restatement: 'So prices rise.', question: 'Why?', rationale: 'to find the cause' });
    expect(m.content).toBe('So prices rise.\n\nWhy?\n\n(to find the cause)');
  });

  test('extractedNameLookup turns ids into names, falling back to the id', () => {
    const nameOf = extractedNameLookup({ variables: [{ id: 'v1', name: 'price' }], stocks: [{ id: 's1', name: 'stock' }] });
    expect(nameOf('v1')).toBe('price');
    expect(nameOf('zzz')).toBe('zzz');
  });

  test('buildFillEquationsPrompt includes the conversation but not system notes', () => {
    const p = buildFillEquationsPrompt([
      { role: 'assistant', content: 'full', question: 'How many customers?' },
      { role: 'user', content: 'About 500' },
      { role: 'assistant', content: '✓ Promoted 2 stocks.', system: true },
    ]);
    expect(p).toContain('Interviewer: How many customers?');
    expect(p).toContain('Person: About 500');
    expect(p).not.toContain('Promoted');
    expect(p).toContain('parameterGuesses');
  });

  test('parseTurnJson tolerates fences and throws SyntaxError on garbage', () => {
    expect(parseTurnJson('```json\n{"question":"q"}\n```').question).toBe('q');
    expect(() => parseTurnJson('nope')).toThrow(SyntaxError);
  });
});
