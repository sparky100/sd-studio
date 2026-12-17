import { describe, test, expect } from 'vitest';
import { designReviewFacts } from '../../src/engine/designReview.js';
import { buildDesignReviewPrompt, parseDesignReview } from '../../src/llm/designReviewNarration.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const bare = {
  name: 'Bare',
  stocks: [{ id: 's1', name: 'Pop', initialValue: '10' }, { id: 's2', name: 'Idle', initialValue: '1' }],
  flows: [{ id: 'f1', name: 'Births', equation: '1', destStockId: 's1', sourceStockId: null }],
  auxiliaries: [], constants: [],
};

describe('designReviewFacts', () => {
  test('an empty model has nothing to review', () => {
    const r = designReviewFacts({ name: 'x' });
    expect(r.findings.map(f => f.id)).toEqual(['structure:empty']);
  });

  test('flags a stock that can never change, no feedback and no reference mode', () => {
    const ids = designReviewFacts(bare).findings.map(f => f.id);
    expect(ids).toContain('structure:stocks-without-flows');
    expect(ids).toContain('structure:no-feedback');
    expect(ids).toContain('reference:none');
  });

  test('always says what it did not check', () => {
    const r = designReviewFacts(bare);
    expect(r.notChecked.join(' ')).toMatch(/boundary/);
    expect(r.notChecked.join(' ')).toMatch(/reference mode/);
  });

  test('a reference mode that is linked and shaped is not flagged', () => {
    const m = { ...bare, referenceModes: [{ id: 'r', variableId: 's1', description: 'd', trendSketch: 'rises' }] };
    expect(designReviewFacts(m).findings.map(f => f.id)).not.toContain('reference:none');
  });

  test('ranks problems and attention ahead of notes, and caps the list', () => {
    const r = designReviewFacts(bare);
    const order = r.findings.map(f => f.severity);
    expect(order).toEqual([...order].sort((a, b) => ['problem', 'attention', 'note'].indexOf(a) - ['problem', 'attention', 'note'].indexOf(b)));
    expect(r.findings.length).toBeLessThanOrEqual(8);
  });

  test('includes the assessor findings by their own ids', () => {
    const assessment = { findings: [{ id: 'robust:clamp', severity: 'attention', message: 'held at zero', variables: [] }, { id: 'readable:thin:x', severity: 'advisory', message: 'n', variables: [] }] };
    const ids = designReviewFacts(bare, { assessment }).findings.map(f => f.id);
    expect(ids).toContain('robust:clamp');
    expect(ids).not.toContain('readable:thin:x');
  });

  test('a reference model with feedback is not told it has none', () => {
    const sir = referenceModels.find(r => /SIR/i.test(r.name || r.model?.name || ''));
    const ids = designReviewFacts(sir.model || sir).findings.map(f => f.id);
    expect(ids).not.toContain('structure:empty');
    expect(ids).not.toContain('structure:no-feedback');
  });
});

describe('design review narration', () => {
  const review = designReviewFacts(bare);
  test('the prompt carries ids, areas and the not-checked list', () => {
    const p = buildDesignReviewPrompt(bare, review);
    expect(p).toContain('[reference:none] (reference)');
    expect(p).toContain('Not checked by the app');
    expect(p).toContain('Each paragraph must begin with the ids it rests on');
  });
  test('a paragraph citing no real finding is dropped', () => {
    const { paragraphs, dropped } = parseDesignReview('[reference:none] Add a reference mode.\n\n[made:up] Invented.\n\nNo citation.', review.findings);
    expect(paragraphs).toHaveLength(1);
    expect(dropped).toBe(2);
  });
});
