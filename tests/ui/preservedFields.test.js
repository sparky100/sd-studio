import { describe, test, expect } from 'vitest';
import { restorePreservedFields, PRESERVED_FIELDS } from '../../src/ui/ai-designer/preservedFields.js';

const sourceModel = {
  stocks: [{ id: 's1', name: 'population' }],
  referenceModes: [{ id: 'rm1', variableId: 's1', description: 'Real trend', sketchData: [{ time: 0, value: 1 }] }],
  evidence: [{ id: 'e1', description: 'Real evidence', dataPoints: [{ time: 0, value: 1 }] }],
  assumptions: [{ id: 'a1', text: 'Real assumption' }],
  backingLinks: [{ id: 'bl1', targetType: 'stock', targetId: 's1' }],
  outputGroups: [{ id: 'g1', name: 'Cash & funding', variableIds: ['s1'] }],
  headlineOutputs: ['s1'],
};

describe('restorePreservedFields', () => {
  test('restores a preserved field the LLM left undefined', () => {
    const candidate = { stocks: [{ id: 's1', name: 'population' }] }; // no referenceModes/evidence/etc.
    const restored = restorePreservedFields(candidate, sourceModel);
    for (const key of PRESERVED_FIELDS) expect(restored[key]).toEqual(sourceModel[key]);
  });

  test('overwrites fabricated/hallucinated content in a preserved field with the source model value — regression guard for the bug where this was only conditional on undefined', () => {
    const candidate = {
      stocks: [{ id: 's1', name: 'population' }],
      evidence: [{ id: 'fake', text: 'The LLM made this up' }],
      assumptions: [{ id: 'fake2', text: 'Also made up' }],
    };
    const restored = restorePreservedFields(candidate, sourceModel);
    expect(restored.evidence).toEqual(sourceModel.evidence);
    expect(restored.assumptions).toEqual(sourceModel.assumptions);
    expect(restored.evidence).not.toContainEqual({ id: 'fake', text: 'The LLM made this up' });
  });

  test('a preserved field returned as an empty array (the intended, well-behaved LLM response) is still replaced with the real source content', () => {
    const candidate = { stocks: [], referenceModes: [], evidence: [], assumptions: [], backingLinks: [] };
    const restored = restorePreservedFields(candidate, sourceModel);
    for (const key of PRESERVED_FIELDS) expect(restored[key]).toEqual(sourceModel[key]);
  });

  test('non-preserved fields pass through from the candidate untouched', () => {
    const candidate = { stocks: [{ id: 's2', name: 'new_stock' }], goals: [{ id: 'g1' }] };
    const restored = restorePreservedFields(candidate, sourceModel);
    expect(restored.stocks).toEqual(candidate.stocks);
    expect(restored.goals).toEqual(candidate.goals);
  });

  test('does not mutate either input', () => {
    const candidate = { stocks: [] };
    const candidateCopy = JSON.parse(JSON.stringify(candidate));
    const sourceCopy = JSON.parse(JSON.stringify(sourceModel));
    restorePreservedFields(candidate, sourceModel);
    expect(candidate).toEqual(candidateCopy);
    expect(sourceModel).toEqual(sourceCopy);
  });

  test('a Describe edit cannot empty or reorder the report sections', () => {
    // The LLM is never asked to curate outputs, so a returned [] (or its own
    // guess at an order) must not survive. Section order is the report.
    const candidate = { stocks: [], outputGroups: [] };
    expect(restorePreservedFields(candidate, sourceModel).outputGroups).toEqual(sourceModel.outputGroups);
    const guessed = { stocks: [], outputGroups: [{ id: 'x', name: 'Invented', variableIds: ['s1'] }] };
    expect(restorePreservedFields(guessed, sourceModel).outputGroups).toEqual(sourceModel.outputGroups);
  });

  test('a Describe edit cannot wipe the chosen headline figures', () => {
    const candidate = { stocks: [], headlineOutputs: [] };
    expect(restorePreservedFields(candidate, sourceModel).headlineOutputs).toEqual(['s1']);
    const guessed = { stocks: [], headlineOutputs: ['invented'] };
    expect(restorePreservedFields(guessed, sourceModel).headlineOutputs).toEqual(['s1']);
  });

  // subModels (ADR-024) is deliberately NOT in PRESERVED_FIELDS — see
  // restorePreservedFields' own comment. It's conditionally restored only
  // when the source model already has real sub-models to protect.
  describe('subModels (conditional, not in PRESERVED_FIELDS)', () => {
    const sourceWithSubModels = { ...sourceModel, subModels: [{ id: 'sm1', name: 'Production', color: '#3498DB', headlineVariableId: 's1' }] };

    test('editing a model that already has sub-models: the source registry wins over whatever the LLM returned', () => {
      const candidate = { stocks: [{ id: 's1' }], subModels: [{ id: 'fake', name: 'Hallucinated' }] };
      const restored = restorePreservedFields(candidate, sourceWithSubModels);
      expect(restored.subModels).toEqual(sourceWithSubModels.subModels);
    });

    test('editing a model that already has sub-models: still restored even if the LLM dropped the field entirely', () => {
      const candidate = { stocks: [{ id: 's1' }] };
      const restored = restorePreservedFields(candidate, sourceWithSubModels);
      expect(restored.subModels).toEqual(sourceWithSubModels.subModels);
    });

    test('generating a brand-new model (source has no sub-models yet): the LLM\'s own freshly-proposed subModels survives untouched', () => {
      const candidate = { stocks: [{ id: 's1' }], subModels: [{ id: 'new1', name: 'Proposed by AI', headlineVariableId: 's1' }] };
      const restored = restorePreservedFields(candidate, sourceModel); // sourceModel has no subModels key at all
      expect(restored.subModels).toEqual(candidate.subModels);
    });

    test('source has an explicit empty subModels array: still does not overwrite the candidate\'s proposal', () => {
      const candidate = { stocks: [{ id: 's1' }], subModels: [{ id: 'new1', name: 'Proposed by AI' }] };
      const restored = restorePreservedFields(candidate, { ...sourceModel, subModels: [] });
      expect(restored.subModels).toEqual(candidate.subModels);
    });

    test('simple model, no sub-models proposed either side: stays an empty array, not restored to undefined', () => {
      const candidate = { stocks: [{ id: 's1' }], subModels: [] };
      const restored = restorePreservedFields(candidate, sourceModel);
      expect(restored.subModels).toEqual([]);
    });
  });
});

// The model's own test suite is not something Describe generates: a
// Describe edit used to drop it, so the regression suite vanished exactly
// when the model changed most (October 2026 review).
describe('the model test suite survives a Describe edit', () => {
  test('tests are restored from the model as it was', () => {
    const tests = [{ id: 't1', variableId: 's1', metric: 'final', expected: 40, tolerance: 1 }];
    const restored = restorePreservedFields({ stocks: [{ id: 's1' }] }, { stocks: [{ id: 's1' }], tests });
    expect(restored.tests).toEqual(tests);
  });
});

describe('layoutHints (A1)', () => {
  test('an edit keeps the existing sub-model order, whatever the LLM returned', () => {
    const source = { subModels: [{ id: 'a' }, { id: 'b' }], layoutHints: { subModelOrder: ['b', 'a'] } };
    const candidate = { subModels: [{ id: 'a' }, { id: 'b' }], layoutHints: { subModelOrder: ['a', 'b'] } };
    expect(restorePreservedFields(candidate, source).layoutHints).toEqual({ subModelOrder: ['b', 'a'] });
  });

  test('a new model keeps the order the LLM proposed', () => {
    const candidate = { subModels: [{ id: 'a' }, { id: 'b' }], layoutHints: { subModelOrder: ['b', 'a'] } };
    expect(restorePreservedFields(candidate, { }).layoutHints).toEqual({ subModelOrder: ['b', 'a'] });
  });
});
