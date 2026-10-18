import { describe, test, expect } from 'vitest';
import { buildCoverageItems } from '../../src/ui/visual-designer/panels/EvidenceCoveragePanel.jsx';

const model = {
  stocks: [{ id: 's1', name: 'reservoir' }],
  flows: [], auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1' }], constants: [{ id: 'c1', name: 'k', value: 1 }],
  causalLinks: [],
  backingLinks: [
    { id: 'b1', recordType: 'assumption', recordId: 'as1', targetType: 'stock', targetId: 's1' },
    { id: 'b2', recordType: 'evidence', recordId: 'ev1', targetType: 'stock', targetId: 's1' },
    { id: 'b3', recordType: 'assumption', recordId: 'as1', targetType: 'variable', targetId: 'a1' },
  ],
};

// The Draw page's Model tab asks for this list several times a render; it is
// built once per model object, and a changed model gets a fresh list.
describe('buildCoverageItems', () => {
  test('evidence wins over assumptions, assumption-only and unbacked are reported', () => {
    const status = Object.fromEntries(buildCoverageItems(model).map(i => [i.id, i.status]));
    expect(status).toEqual({ s1: 'evidenced', a1: 'assumed', c1: 'unbacked' });
  });

  test('is reused for the same model and rebuilt for an edited one', () => {
    const first = buildCoverageItems(model);
    expect(buildCoverageItems(model)).toBe(first);
    const edited = { ...model, backingLinks: [] };
    expect(buildCoverageItems(edited)).not.toBe(first);
    expect(buildCoverageItems(edited).every(i => i.status === 'unbacked')).toBe(true);
  });
});
