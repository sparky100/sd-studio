import { describe, expect, test } from 'vitest';
import { buildFocusedDependencyGraph } from '../../src/ui/visual-designer/focusedDependencyGraph.js';

const model = {
  stocks: [{ id: 's', name: 'Inventory', initialEquation: 'Start', sourceStockId: null }],
  flows: [{ id: 'f', name: 'Sales', equation: 'Demand', sourceStockId: 's' }],
  auxiliaries: [
    { id: 'd', name: 'Demand', equation: 'Multiplier * Start' },
    { id: 'm', name: 'Multiplier', equation: '2' },
  ],
  constants: [{ id: 'c', name: 'Start', value: 100 }],
  tableFunctions: [],
};

describe('buildFocusedDependencyGraph', () => {
  test('returns null for an unknown target', () => {
    expect(buildFocusedDependencyGraph(model, 'unknown')).toBeNull();
  });

  test('starts at one upstream level and ignores unrelated variables', () => {
    const result = buildFocusedDependencyGraph(model, 'd');
    expect(result.nodes.map(n => n.id).sort()).toEqual(['c', 'd', 'm']);
    expect(result.edges.map(e => [e.source, e.target, e.type]).sort()).toEqual([
      ['c', 'd', 'equation'], ['m', 'd', 'equation'],
    ]);
  });

  test('expands requested visible inputs only and deduplicates shared inputs', () => {
    const result = buildFocusedDependencyGraph(model, 'f', ['d']);
    expect(result.nodes.map(n => n.id).sort()).toEqual(['c', 'd', 'f', 'm']);
    expect(result.edges).toHaveLength(3);
  });

  test('distinguishes a stock initial condition from its outflow', () => {
    const result = buildFocusedDependencyGraph(model, 's');
    expect(result.edges.map(e => [e.source, e.target, e.type]).sort()).toEqual([
      ['c', 's', 'initial-condition'], ['f', 's', 'outflow'],
    ]);
  });

  test('handles a cycle without infinite expansion or duplicate nodes', () => {
    const cyclic = {
      ...model,
      auxiliaries: [
        { id: 'a', name: 'A', equation: 'B + 1' },
        { id: 'b', name: 'B', equation: 'A + 1' },
      ],
    };
    const result = buildFocusedDependencyGraph(cyclic, 'a', ['b']);
    expect(result.nodes.map(n => n.id).sort()).toEqual(['a', 'b']);
    expect(result.edges).toHaveLength(2);
    expect(result.edges.every(e => e.cycle)).toBe(true);
  });

  test('reports malformed equations instead of implying no inputs', () => {
    const broken = { ...model, auxiliaries: [{ id: 'x', name: 'Broken', equation: 'Missing + 1' }] };
    const result = buildFocusedDependencyGraph(broken, 'x');
    expect(result.nodes).toHaveLength(1);
    expect(result.warnings.some(w => w.type === 'parse-error')).toBe(true);
  });

  test('does not mutate the model and returns deterministic output', () => {
    const before = JSON.stringify(model);
    expect(buildFocusedDependencyGraph(model, 's')).toEqual(buildFocusedDependencyGraph(model, 's'));
    expect(JSON.stringify(model)).toBe(before);
  });
});
