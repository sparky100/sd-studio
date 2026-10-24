import { describe, test, expect } from 'vitest';
import { applyDefaultCollapse, DEFAULT_COLLAPSE_MIN_VARIABLES } from '../../src/ui/visual-designer/layoutPipeline.js';

// C1: large models open with every sub-model collapsed, once.
function bigModel(variables, extra = {}) {
  const stocks = Array.from({ length: variables }, (_, i) => ({ id: `s${i}`, name: `s${i}`, subModelId: i % 2 ? 'smA' : 'smB' }));
  return {
    stocks, flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
    subModels: [{ id: 'smA', name: 'A' }, { id: 'smB', name: 'B' }],
    graph: {},
    ...extra,
  };
}

describe('applyDefaultCollapse (C1)', () => {
  test('a model at the threshold collapses every sub-model', () => {
    const out = applyDefaultCollapse(bigModel(DEFAULT_COLLAPSE_MIN_VARIABLES));
    expect(out.graph.subModelLayout).toEqual({ smA: { collapsed: true }, smB: { collapsed: true } });
  });

  test('a smaller model is left open', () => {
    const model = bigModel(DEFAULT_COLLAPSE_MIN_VARIABLES - 1);
    expect(applyDefaultCollapse(model)).toBe(model);
  });

  test('a model with one sub-model (or none) is left open', () => {
    const one = bigModel(100, { subModels: [{ id: 'smA', name: 'A' }] });
    expect(applyDefaultCollapse(one)).toBe(one);
    const none = bigModel(100, { subModels: [] });
    expect(applyDefaultCollapse(none)).toBe(none);
  });

  test('existing sub-model layout state is never overwritten, even when expanded', () => {
    const model = bigModel(100, { graph: { subModelLayout: { smA: { collapsed: false } } } });
    expect(applyDefaultCollapse(model)).toBe(model);
  });

  test('applying it twice changes nothing the second time', () => {
    const once = applyDefaultCollapse(bigModel(100));
    expect(applyDefaultCollapse(once)).toBe(once);
  });
});
