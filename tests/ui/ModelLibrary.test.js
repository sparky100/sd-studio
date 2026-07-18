import { describe, test, expect, vi } from 'vitest';

// ModelLibrary.jsx imports src/db/models.js, which imports the real
// Supabase singleton client — mock it the same way tests/ui/db.test.js does
// (see tests/ui/ScenarioPanel.test.js for the same pattern).
vi.mock('../../src/db/supabase.js', () => ({
  supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: null, error: null }) })) },
}));

import { filterModels, allTags } from '../../src/ui/library/ModelLibrary.jsx';

function model(overrides) {
  return { id: 'm1', name: 'Inventory Model', description: 'A simple inventory system', tags: [], ...overrides };
}

describe('filterModels', () => {
  const models = [
    model({ id: '1', name: 'Inventory Model', description: 'stock control', tags: ['operations'] }),
    model({ id: '2', name: 'SIR Epidemic', description: 'disease spread', tags: ['health', 'reference'] }),
    model({ id: '3', name: 'Bass Diffusion', description: 'product adoption', tags: ['reference'] }),
  ];

  test('no search/tag returns everything', () => {
    expect(filterModels(models, '', null)).toHaveLength(3);
  });

  test('search matches name case-insensitively', () => {
    expect(filterModels(models, 'sir', null).map(m => m.id)).toEqual(['2']);
  });

  test('search matches description', () => {
    expect(filterModels(models, 'adoption', null).map(m => m.id)).toEqual(['3']);
  });

  test('tag filter narrows to models with that tag', () => {
    expect(filterModels(models, '', 'reference').map(m => m.id)).toEqual(['2', '3']);
  });

  test('search and tag filter combine (AND, not OR)', () => {
    expect(filterModels(models, 'bass', 'reference').map(m => m.id)).toEqual(['3']);
    expect(filterModels(models, 'sir', 'operations')).toEqual([]);
  });

  test('no match returns an empty array, not undefined', () => {
    expect(filterModels(models, 'nonexistent', null)).toEqual([]);
  });
});

describe('allTags', () => {
  test('returns the sorted union of tags across all models', () => {
    const models = [model({ tags: ['b', 'a'] }), model({ tags: ['c'] }), model({ tags: [] })];
    expect(allTags(models)).toEqual(['a', 'b', 'c']);
  });

  test('deduplicates repeated tags', () => {
    const models = [model({ tags: ['x'] }), model({ tags: ['x'] })];
    expect(allTags(models)).toEqual(['x']);
  });

  test('empty when no model has tags', () => {
    expect(allTags([model({ tags: [] }), model({ tags: undefined })])).toEqual([]);
  });
});
