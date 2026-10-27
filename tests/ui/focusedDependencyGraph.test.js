import { describe, expect, test, vi } from 'vitest';
import * as explanation from '../../src/engine/modelExplanation.js';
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
  test('keeps both stock contribution directions and types with explicit signs', () => {
    const result = buildFocusedDependencyGraph({ ...model, flows: [
      ...model.flows, { id: 'in', name: 'Supply', equation: '1', destStockId: 's' },
    ] }, 's');
    expect(result.edges.find(e => e.type === 'inflow')).toMatchObject({
      source: 'in', target: 's', contributionSign: 1,
    });
    expect(result.edges.find(e => e.type === 'outflow')).toMatchObject({
      source: 'f', target: 's', contributionSign: -1,
    });
    expect(result.edges.find(e => e.type === 'initial-condition')).not.toHaveProperty('contributionSign');
  });

  test('distinguishes an uninspected dependency from a genuine calculated leaf', () => {
    const limited = buildFocusedDependencyGraph(model, 'd');
    expect(limited.nodes.find(n => n.id === 'm')).toMatchObject({ truncated: true, expandable: true });
    expect(limited.warnings).toContainEqual({ variableId: 'm', type: 'truncated', message: 'Expansion stopped at depth 1.' });
    const expanded = buildFocusedDependencyGraph(model, 'd', ['m']);
    expect(expanded.nodes.find(n => n.id === 'm')).toMatchObject({ truncated: false, expandable: false });
    expect(expanded.warnings).toEqual([]);
  });

  test('retains parse diagnostics when an explicitly expanded dependency is encountered again', () => {
    const broken = { ...model, auxiliaries: [
      { id: 'a', name: 'A', equation: 'B + C' },
      { id: 'b', name: 'B', equation: 'Missing + 1' },
      { id: 'c2', name: 'C', equation: 'B' },
    ] };
    const result = buildFocusedDependencyGraph(broken, 'a', ['b', 'c2']);
    expect(result.nodes.find(n => n.id === 'b')).toMatchObject({ truncated: false, expandable: false, parseError: expect.any(String) });
    expect(result.warnings).toEqual([{ variableId: 'b', type: 'parse-error', message: expect.any(String) }]);
  });

  test('preserves missing-reference and truncation diagnostics from an expanded derivation', () => {
    const original = explanation.buildDerivation;
    const spy = vi.spyOn(explanation, 'buildDerivation').mockImplementation((m, id, options) => {
      const node = original(m, id, options);
      return id === 'd' ? { ...node, truncated: true, note: 'Node budget reached.',
        children: [...node.children, { missing: true, name: 'Absent', id: null }] } : node;
    });
    try {
      const result = buildFocusedDependencyGraph(model, 'f', ['d', 'm']);
      expect(result.warnings).toContainEqual({ variableId: 'd', type: 'missing-reference', message: 'Absent' });
      expect(result.warnings).toContainEqual({ variableId: 'd', type: 'truncated', message: 'Node budget reached.' });
    } finally { spy.mockRestore(); }
  });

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
