import { describe, test, expect } from 'vitest';
import { restorePreservedFields, PRESERVED_FIELDS } from '../../src/ui/ai-designer/preservedFields.js';

const sourceModel = {
  stocks: [{ id: 's1', name: 'population' }],
  referenceModes: [{ id: 'rm1', variableId: 's1', description: 'Real trend', sketchData: [{ time: 0, value: 1 }] }],
  evidence: [{ id: 'e1', description: 'Real evidence', dataPoints: [{ time: 0, value: 1 }] }],
  assumptions: [{ id: 'a1', text: 'Real assumption' }],
  backingLinks: [{ id: 'bl1', targetType: 'stock', targetId: 's1' }],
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
});
