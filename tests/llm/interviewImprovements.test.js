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
  test('a second promotion retains links and flow endpoints to previously promoted Interview variables', () => {
    // First promotion assigned fresh model IDs. The session still refers to
    // its original extracted IDs, and later filtering excludes those items.
    const live = {
      stocks: [{ id: 'live-pop', name: 'Population' }],
      flows: [], auxiliaries: [], constants: [{ id: 'live-rate', name: 'birth_rate' }],
      causalLinks: [],
    };
    const fullDraft = {
      stocks: [{ id: 'draft-pop', name: 'Population' }],
      flows: [{ id: 'draft-births', name: 'births', sourceStockId: null, destStockId: 'draft-pop' }],
      auxiliaries: [], constants: [{ id: 'draft-rate', name: 'birth_rate' }],
      causalLinks: [{ id: 'draft-link', fromId: 'draft-rate', toId: 'draft-births' }],
      referenceModes: [{ id: 'draft-rm', variableId: 'draft-pop', trendSketch: 'growing' }],
      evidence: [], assumptions: [], backingLinks: [], openQuestions: [],
    };
    const promotedIds = new Set(['draft-pop', 'draft-rate']);
    const newOnly = Object.fromEntries(Object.entries(fullDraft).map(([key, values]) =>
      [key, values.filter(item => !promotedIds.has(item.id))]));
    const { draft, preMapped } = matchDraftToExisting(newOnly, live, fullDraft);
    expect(preMapped.get('draft-pop')).toBe('live-pop');
    expect(preMapped.get('draft-rate')).toBe('live-rate');
    const result = remapDraftIds(draft, preMapped);
    expect(result.flows[0].destStockId).toBe('live-pop');
    expect(result.causalLinks).toHaveLength(1);
    expect(result.causalLinks[0].fromId).toBe('live-rate');
    expect(result.causalLinks[0].toId).toBe(result.flows[0].id);
    expect(result.referenceModes[0].variableId).toBe('live-pop');
    expect(result.dropped.causalLinks).toBe(0);
    expect(result.dropped.unattachedReferenceModes).toBe(0);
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

describe('Phase 4.1: prototyping-first Interview prompts', () => {
  const makePrompt = strategy => strategy.buildTurnPrompt({
    transcript: [], existingModel: model,
    extractedState: {
      variables: [{ id: 'v1', name: 'price', type: 'auxiliary' }],
      causalLinks: [{ id: 'cl1', fromId: 'v1', toId: 'S_POP', polarity: '-' }],
      referenceModes: [{ id: 'rm1', variableId: 'S_POP', description: 'Growth', trendSketch: 'rises' }],
      backingLinks: [],
    },
  }, 'I am testing a hypothetical system.');

  test('all three strategies default to exploratory modelling and prohibit unsolicited research', () => {
    expect(STRATEGY_LIST).toHaveLength(3);
    for (const strategy of STRATEGY_LIST) {
      const prompt = makePrompt(strategy);
      expect(prompt).toContain('PROTOTYPE FIRST');
      expect(prompt).toContain('Do NOT search for sources, conduct research, demand proof');
      expect(prompt).toContain('A missing backing link is allowed');
      expect(prompt).toContain('not annotated');
      expect(prompt).toContain('ROUGH NUMBERS');
      expect(prompt).toContain('do not require it to promote');
      expect(prompt).not.toContain('Never let an asserted causal link or reference-mode trend go unbacked');
      expect(prompt).not.toContain('follow up lightly with "how do you know?"');
    }
  });

  test('all strategies retain optional source-backed and rigorous workflows', () => {
    for (const strategy of STRATEGY_LIST) {
      const prompt = makePrompt(strategy);
      expect(prompt).toContain('explicitly asks for evidence capture');
      expect(prompt).toContain('research-grade interview');
      expect(prompt).toContain('do not browse or research unless separately requested and authorised');
      expect(prompt).toContain('Never invent sources');
      expect(prompt).toContain('"backingLinks"');
      expect(prompt).toContain('one useful question per turn');
    }
  });

  test('reference-mode-first permits imagined or expected trends', () => {
    const strategy = STRATEGY_LIST.find(s => s.id === 'reference_mode_first');
    expect(makePrompt(strategy)).toContain('observed or hypothetical trend');
  });

  test('causal mapping asks one question and can explore hypotheses', () => {
    const strategy = STRATEGY_LIST.find(s => s.id === 'causal_mapping');
    const prompt = makePrompt(strategy);
    expect(prompt).toContain('investigate polarity and delay on later turns');
    expect(prompt).toContain('exploratory hypotheses');
  });

  test('iceberg accepts hypothetical incidents instead of demanding a real event', () => {
    const strategy = STRATEGY_LIST.find(s => s.id === 'structural_iceberg');
    const prompt = makePrompt(strategy);
    expect(prompt).toContain('plausible imagined incident');
    expect(prompt).toContain('Do not require a full evidence audit');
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

describe('model-informed Interview context', () => {
  const informedModel = {
    stocks: [{ id: 'stock', name: 'Inventory', initialEquation: '100', units: 'units' }],
    flows: [{ id: 'flow', name: 'Sales', sourceStockId: 'stock', destStockId: null, equation: 'demand', units: 'units/week' }],
    auxiliaries: [{ id: 'aux', name: 'Demand', equation: 'Base_Demand * price_factor' }],
    constants: [{ id: 'rate', name: 'Base_Demand', value: 12 }],
    causalLinks: [{ fromId: 'aux', toId: 'flow', polarity: '+' }],
    referenceModes: [{ variableId: 'stock', description: 'Inventory oscillates' }],
    assumptions: [{ text: 'Supplier lead times remain stable' }],
  };

  test('each strategy receives real stock-flow topology, causal influences and parameters', () => {
    for (const strategy of STRATEGY_LIST) {
      const prompt = strategy.buildTurnPrompt({ existingModel: informedModel, transcript: [] }, 'opening');
      expect(prompt).toContain('Inventory [Inventory -> outside model]: equation=demand');
      expect(prompt).toContain('initial=100');
      expect(prompt).toContain('Demand -> Sales (+)');
      expect(prompt).toContain('Base_Demand=12');
      expect(prompt).toContain('Inventory oscillates');
      expect(prompt).toContain('Supplier lead times remain stable');
      expect(prompt).toContain('NOT independently verified');
      expect(prompt).toContain('Keep the first question open and exploratory');
    }
  });

  test('large existing model stays bounded and notes what has been omitted', () => {
    const bigModel = {
      stocks: Array.from({ length: 25 }, (_, i) => ({ id: 's' + i, name: 'Stock ' + i, initialEquation: '42' })),
      flows: Array.from({ length: 65 }, (_, i) => ({ id: 'f' + i, name: 'Flow ' + i, equation: '12' })),
      auxiliaries: Array.from({ length: 160 }, (_, i) => ({ id: 'a' + i, name: 'Aux ' + i, equation: '3' })),
      constants: Array.from({ length: 140 }, (_, i) => ({ id: 'c' + i, name: 'Constant ' + i, value: i })),
      causalLinks: Array.from({ length: 650 }, (_, i) => ({ fromId: 'a' + (i % 160), toId: 'f' + (i % 65), polarity: '+' })),
    };
    const text = existingModelInstructions(bigModel);
    expect(text.length).toBeLessThan(9100);
    expect(text).toContain('650');
    expect(text).toMatch(/omitted/);
  });

  test('an existing empty model retains the new-model guidance', () => {
    expect(existingModelInstructions({ stocks: [], flows: [] })).toContain('everything you extract is new');
  });
});
