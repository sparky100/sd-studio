import { test, expect } from 'vitest';
import { applyAutoGhostPolicy } from '../../src/ui/visual-designer/autoGhosting.js';

test('the retired policy cannot create or rewrite ghosts for historical callers', () => {
  const ghosts = [{ id: 'legacy', variableId: 'stock', x: 17, y: 29, note: 'keep' }];
  const model = {
    stocks: [{ id: 'stock', name: 'Stock', subModelId: 'home' }],
    auxiliaries: Array.from({ length: 4 }, (_, i) => ({
      id: `a${i}`, name: `Reader ${i}`, equation: 'Stock', subModelId: 'remote',
    })),
    graph: { ghosts, autoGhostSeen: ['previous'] },
  };
  const before = structuredClone(model);
  expect(applyAutoGhostPolicy(model, {})).toBeNull();
  expect(model).toEqual(before);
  expect(model.graph.ghosts).toBe(ghosts);
});
