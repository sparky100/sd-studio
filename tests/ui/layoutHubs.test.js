import { describe, test, expect } from 'vitest';
import { findLayoutHubs } from '../../src/ui/visual-designer/layoutHubs.js';

function base(overrides = {}) {
  return {
    id: 'hubs-test',
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
    subModels: [{ id: 'A', name: 'Alpha' }, { id: 'B', name: 'Beta' }],
    graph: { nodes: {} },
    ...overrides,
  };
}

describe('findLayoutHubs', () => {
  test('a model with no structural connections has no hubs', () => {
    expect(findLayoutHubs(base())).toEqual([]);
    expect(findLayoutHubs(base({ auxiliaries: [{ id: 'a', name: 'A', equation: '1', subModelId: 'A' }] }))).toEqual([]);
  });

  test('counts distinct neighbours and cross-sub-model readers, deduping causal links', () => {
    const model = base({
      auxiliaries: [
        { id: 'shared', name: 'Shared', equation: '1', subModelId: 'A' },
        { id: 'r1', name: 'Reader One', equation: 'Shared', subModelId: 'B' },
        { id: 'r2', name: 'Reader Two', equation: 'Shared * 2', subModelId: 'B' },
        { id: 'r3', name: 'Reader Three', equation: 'Shared * 3', subModelId: 'A' },
      ],
      // These duplicate the equation relationships above and must not double-count.
      causalLinks: [
        { id: 'c1', fromId: 'shared', toId: 'r1', polarity: '+' },
        { id: 'c2', fromId: 'shared', toId: 'r2', polarity: '+' },
      ],
    });
    const hubs = findLayoutHubs(model);
    const shared = hubs.find(h => h.id === 'shared');
    expect(shared).toMatchObject({
      kind: 'auxiliary',
      subModelId: 'A',
      neighbourCount: 3,
      crossSubModelCount: 2,
      crossSubModelReaderCount: 2,
      crossSubModelReaders: ['r1', 'r2'],
      ghostableKind: 'auxiliary',
      canGhost: true,
    });
    expect(shared.crossSubModelReaders.sort()).toEqual(['r1', 'r2']);
    expect(shared.neighbourCount).toBe(new Set([...shared.crossSubModelReaders, 'r3']).size);
  });

  test('counts stock/flow pipes as structural neighbours', () => {
    const model = base({
      stocks: [
        { id: 's1', name: 'Stock One', initialEquation: '1', subModelId: 'A' },
        { id: 's2', name: 'Stock Two', initialEquation: '1', subModelId: 'A' },
      ],
      flows: [{ id: 'f1', name: 'Transfer', equation: '1', sourceStockId: 's1', destStockId: 's2', subModelId: 'A' }],
    });
    const hubs = findLayoutHubs(model);
    expect(hubs.find(h => h.id === 'f1').neighbourCount).toBe(2);
    expect(hubs.find(h => h.id === 's1').neighbourCount).toBe(1);
    expect(hubs.find(h => h.id === 's2').neighbourCount).toBe(1);
  });

  test('ghost suggestions only for ghostable kinds read across sub-models', () => {
    const model = base({
      stocks: [{ id: 'stock', name: 'Stock', initialEquation: '1', subModelId: 'A' }],
      constants: [{ id: 'local', name: 'Local', value: 2, subModelId: 'A' }],
      auxiliaries: [
        { id: 'crossReader', name: 'Cross Reader', equation: 'Stock', subModelId: 'B' },
        { id: 'sameReader', name: 'Same Reader', equation: 'Local', subModelId: 'A' },
        { id: 'stockReader', name: 'Stock Reader', equation: 'Stock * 2', subModelId: 'B' },
      ],
    });
    const hubs = findLayoutHubs(model);
    // A stock may have cross-sub-model readers but is never ghostable.
    expect(hubs.find(h => h.id === 'stock').canGhost).toBe(false);
    // Local is a constant (ghostable) but is read only inside its own sub-model.
    expect(hubs.find(h => h.id === 'local')).toMatchObject({ ghostableKind: 'constant', crossSubModelReaderCount: 0, canGhost: false });
  });

  test('limits the result, is deterministic and ignores position changes', () => {
    const readers = Array.from({ length: 7 }, (_, i) => ({
      id: `r${i}`, name: `Reader ${i}`, equation: 'Center * 1', subModelId: 'B',
    }));
    const model = base({
      auxiliaries: [{ id: 'center', name: 'Center', equation: '1', subModelId: 'A' }, ...readers],
      graph: { nodes: { center: { x: 100, y: 100 }, r0: { x: 0, y: 0 } } },
    });
    const first = findLayoutHubs(model, { limit: 5 });
    expect(first).toHaveLength(5);
    expect(first[0].id).toBe('center');
    expect(first[0]).toMatchObject({ neighbourCount: 7, crossSubModelCount: 7, score: 14 });
    expect(findLayoutHubs(model, { limit: 5 })).toEqual(first);
    const dragged = { ...model, graph: { nodes: { center: { x: 999, y: -400 }, r0: { x: 12, y: 34 } } } };
    expect(findLayoutHubs(dragged, { limit: 5 })).toEqual(first);
    expect(findLayoutHubs(model, { limit: 0 })).toEqual([]);
  });
});
