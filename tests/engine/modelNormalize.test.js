import { describe, test, expect } from 'vitest';
import { normalizeSubModels } from '../../src/engine/modelNormalize.js';

describe('normalizeSubModels', () => {
  test('a model with no sectors at all passes through unchanged, gaining an empty subModels registry', () => {
    const m = { id: 'm1', stocks: [{ id: 's1', name: 'S' }] };
    const out = normalizeSubModels(m);
    expect(out.subModels).toEqual([]);
    expect(out.stocks).toEqual(m.stocks); // untouched, not even a shallow-copied entry
  });

  test('migrates legacy sectors/sectorId to subModels/subModelId, additively', () => {
    const m = {
      sectors: [{ id: 'sec1', name: 'Production', color: '#3498DB' }],
      stocks: [{ id: 's1', name: 'S', sectorId: 'sec1' }],
      flows: [{ id: 'f1', name: 'F' }], // no sectorId — must pass through untouched
      auxiliaries: [],
      constants: [{ id: 'c1', name: 'C', sectorId: 'sec1' }],
    };
    const out = normalizeSubModels(m);

    expect(out.subModels).toEqual([{ id: 'sec1', name: 'Production', color: '#3498DB', headlineVariableId: null }]);
    expect(out.stocks[0].subModelId).toBe('sec1');
    expect(out.constants[0].subModelId).toBe('sec1');
    expect(out.flows[0].subModelId).toBeUndefined();

    // Non-destructive: old fields are left in place, untouched.
    expect(out.sectors).toEqual(m.sectors);
    expect(out.stocks[0].sectorId).toBe('sec1');
  });

  test('is idempotent — running twice never double-migrates or drops data', () => {
    const m = {
      sectors: [{ id: 'sec1', name: 'Production', color: '#3498DB' }],
      stocks: [{ id: 's1', name: 'S', sectorId: 'sec1' }],
    };
    const once = normalizeSubModels(m);
    const twice = normalizeSubModels(once);
    expect(twice).toBe(once); // early-return no-op, not just deep-equal
    expect(twice.subModels).toEqual(once.subModels);
  });

  test('handles a null/undefined modelJson gracefully', () => {
    expect(normalizeSubModels(null)).toBe(null);
    expect(normalizeSubModels(undefined)).toBe(undefined);
  });
});
