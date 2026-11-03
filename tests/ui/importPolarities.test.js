import { describe, test, expect } from 'vitest';
import { resolveImportPolarities, importPolarityMessage } from '../../src/ui/shared/importPolarities.js';

describe('import polarity resolution', () => {
  test('fills provable signs, preserves assertions and retains ambiguous and sketch links', () => {
    const model = {
      constants: [{ id: 'x', name: 'x', value: 2 }],
      auxiliaries: [
        { id: 'up', name: 'up', equation: 'x * 2' },
        { id: 'down', name: 'down', equation: '10 - x' },
        { id: 'mixed', name: 'mixed', equation: 'x * (10 - x)' },
        { id: 'sketch', name: 'sketch' },
      ],
      stocks: [{ id: 's', name: 's', initialEquation: 'x * 3' }],
      causalLinks: [
        { id: 'a', fromId: 'x', toId: 'up', polarity: '?' },
        { id: 'b', fromId: 'x', toId: 'down', polarity: 'unknown' },
        { id: 'c', fromId: 'x', toId: 'mixed', polarity: '?' },
        { id: 'd', fromId: 'x', toId: 'sketch', polarity: '?' },
        { id: 'e', fromId: 'x', toId: 'up', polarity: '-', polaritySource: 'manual' },
        { id: 'f', fromId: 'x', toId: 's' },
        { id: 'g', fromId: 'x', toId: 'down', polarity: '+' },
      ],
    };
    const snapshot = JSON.stringify(model);
    const result = resolveImportPolarities(model);
    expect(result.updated).toBe(3);
    expect(result.unresolved.map(l => l.id)).toEqual(['c', 'd']);
    expect(result.model.causalLinks.map(l => l.polarity)).toEqual(['+', '-', '?', '?', '-', '+', '+']);
    expect(result.model.causalLinks[0].polaritySource).toBe('equation');
    expect(JSON.stringify(model)).toBe(snapshot);
    expect(resolveImportPolarities(result.model).updated).toBe(0);
  });

  test('handles empty imports and reports counts with singular wording', () => {
    expect(resolveImportPolarities(undefined).updated).toBe(0);
    expect(resolveImportPolarities({}).unresolved).toEqual([]);
    expect(importPolarityMessage(1, 1)).toContain('1 link needs review');
    expect(importPolarityMessage(2, 0)).toBe('Updated polarity for 2 links from the model’s equations.');
  });
});
