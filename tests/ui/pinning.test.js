import { describe, test, expect } from 'vitest';
import { isPinned, pinIds, unpinIds } from '../../src/ui/visual-designer/pinning.js';

describe('pinning.js', () => {
  test('isPinned is false for a model with no graph.pinnedIds at all', () => {
    expect(isPinned({}, 's1')).toBe(false);
    expect(isPinned({ graph: {} }, 's1')).toBe(false);
  });

  test('isPinned reflects membership in graph.pinnedIds', () => {
    const model = { graph: { pinnedIds: ['s1', 'f1'] } };
    expect(isPinned(model, 's1')).toBe(true);
    expect(isPinned(model, 's2')).toBe(false);
  });

  test('pinIds adds a new id', () => {
    const model = { graph: { pinnedIds: ['s1'] } };
    expect(pinIds(model, ['f1']).sort()).toEqual(['f1', 's1']);
  });

  test('pinIds is idempotent — pinning an already-pinned id changes nothing', () => {
    const model = { graph: { pinnedIds: ['s1'] } };
    expect(pinIds(model, ['s1'])).toEqual(['s1']);
  });

  test('pinIds works from a model with no graph.pinnedIds yet', () => {
    expect(pinIds({}, ['s1'])).toEqual(['s1']);
  });

  test('pinIds accepts multiple ids at once, de-duplicated', () => {
    const model = { graph: { pinnedIds: ['s1'] } };
    expect(pinIds(model, ['s1', 'f1', 'f1']).sort()).toEqual(['f1', 's1']);
  });

  test('unpinIds removes only the given ids', () => {
    const model = { graph: { pinnedIds: ['s1', 'f1', 'a1'] } };
    expect(unpinIds(model, ['f1']).sort()).toEqual(['a1', 's1']);
  });

  test('unpinIds on a not-pinned id is a no-op', () => {
    const model = { graph: { pinnedIds: ['s1'] } };
    expect(unpinIds(model, ['nonexistent'])).toEqual(['s1']);
  });

  test('unpinIds on an empty/absent pinnedIds returns an empty array, not throws', () => {
    expect(unpinIds({}, ['s1'])).toEqual([]);
  });
});
