import { describe, expect, test, vi } from 'vitest';
import * as explanation from '../../src/engine/modelExplanation.js';
import { buildFocusedDependencyGraph, buildFocusedBothGraph, buildFocusedInfluenceIndex, buildFocusedInfluenceGraph, buildSubModelBoundaryGraph } from '../../src/ui/visual-designer/focusedDependencyGraph.js';
import { layoutFocusedDependencies } from '../../src/ui/visual-designer/focusedDependencyLayout.js';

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

describe('buildFocusedBothGraph', () => {
  const both = {
    stocks: [], flows: [], constants: [],
    auxiliaries: [
      { id: 'target', name: 'Target', equation: 'Input + Feedback' },
      { id: 'input', name: 'Input', equation: 'Base' },
      { id: 'signal', name: 'Signal', equation: 'Target' },
      { id: 'feedback', name: 'Feedback', equation: 'Target' },
      { id: 'base', name: 'Base', equation: '1' },
    ],
  };

  test('unions both directions and tags each node with its side', () => {
    const result = buildFocusedBothGraph(both, 'target', ['input']);
    expect(result.direction).toBe('both');
    const side = Object.fromEntries(result.nodes.map(node => [node.id, node.focusSide]));
    expect(side).toEqual({ target: 'target', input: 'upstream', base: 'upstream', signal: 'downstream', feedback: 'both' });
    expect(result.edges.map(edge => [edge.source, edge.target]).sort()).toEqual([
      ['base', 'input'], ['feedback', 'target'], ['input', 'target'], ['target', 'feedback'], ['target', 'signal'],
    ].sort());
  });

  test('can build both from an existing influence index and keeps the target once', () => {
    const index = buildFocusedInfluenceIndex(both);
    const result = buildFocusedBothGraph(both, 'target', [], { index });
    expect(result.nodes.filter(node => node.id === 'target')).toHaveLength(1);
    expect(result.nodes.find(node => node.id === 'feedback')).toMatchObject({ focusSide: 'both' });
  });

  test('caps each side separately, with direction-specific "more" nodes', () => {
    const wide = {
      stocks: [], flows: [], constants: [],
      auxiliaries: [
        { id: 'target', name: 'Target', equation: Array.from({ length: 10 }, (_, i) => `In${i}`).join(' + ') },
        ...Array.from({ length: 10 }, (_, i) => ({ id: `in${i}`, name: `In${i}`, equation: '1' })),
        ...Array.from({ length: 10 }, (_, i) => ({ id: `out${i}`, name: `Out${i}`, equation: 'Target' })),
      ],
    };
    const result = buildFocusedBothGraph(wide, 'target', [], { cap: 8 });
    const more = result.nodes.filter(node => node.kind === 'more').sort((a, b) => a.id.localeCompare(b.id));
    expect(more.map(node => [node.id, node.moreDirection, node.hidden])).toEqual([
      ['more-out:target', 'out', 2],
      ['more:target', 'in', 2],
    ]);
  });
});

describe('direct influences', () => {
  const influences = (input, id, expanded = []) => buildFocusedInfluenceGraph(buildFocusedInfluenceIndex(input), id, expanded);

  test('shows direct equation consumers only, ignoring manual links and graph positions', () => {
    const input = { ...model, causalLinks: [{ fromId: 'm', toId: 's', polarity: '-' }],
      graph: { nodes: { s: { x: 0, y: 0 }, m: { x: 0, y: 0 } } } };
    const result = influences(input, 'm');
    expect(result.nodes.map(node => node.id).sort()).toEqual(['d', 'm']);
    expect(result.edges).toEqual([expect.objectContaining({ source: 'm', target: 'd', type: 'equation' })]);
    // Sign comes from the consumer's own equation ('Multiplier * Start'), never from the manual link's '-'.
    expect(result.edges[0]).toMatchObject({ polarity: '+', contributionSign: 1 });
    expect(influences(input, 'm', ['d']).nodes.map(node => node.id).sort()).toEqual(['d', 'f', 'm']);
    expect(influences(input, 'm', ['f']).nodes.map(node => node.id).sort()).toEqual(['d', 'm']);
  });

  test('a flow contributes to both endpoint stocks with the original signs', () => {
    const input = { ...model, stocks: [...model.stocks, { id: 'dest', name: 'Delivered', initialEquation: '0' }],
      flows: [{ ...model.flows[0], destStockId: 'dest' }] };
    const result = influences(input, 'f');
    expect(result.nodes.map(node => node.id).sort()).toEqual(['dest', 'f', 's']);
    expect(result.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'f', target: 's', type: 'outflow', contributionSign: -1 }),
      expect.objectContaining({ source: 'f', target: 'dest', type: 'inflow', contributionSign: 1 }),
    ]));
    expect(influences(input, 's').nodes.map(node => node.id)).toEqual(['s']);
    expect(influences(input, 'dest').edges).toEqual([]);
  });

  test('a stock influences a flow only through a real equation reference; feedback remains distinct from its outflow', () => {
    const input = { ...model, flows: [{ ...model.flows[0], equation: 'Inventory * Demand' }] };
    const result = influences(input, 's');
    expect(result.edges).toEqual([expect.objectContaining({ source: 's', target: 'f', type: 'equation', cycle: false })]);
    expect(result.edges[0].contributionSign).toBe(1); // Demand's positive equation proves the factor sign
    const expanded = influences(input, 's', ['f']);
    expect(expanded.nodes.map(node => node.id).sort()).toEqual(['f', 's']);
    expect(expanded.edges).toHaveLength(2);
    expect(expanded.edges.every(edge => edge.cycle)).toBe(true);
    expect(expanded.edges.find(edge => edge.type === 'outflow').contributionSign).toBe(-1);
  });

  test('includes initial-condition consumers and deduplicates repeated equation references', () => {
    const input = { ...model, auxiliaries: [{ id: 'd', name: 'Demand', equation: 'Start + Start' }] };
    const result = influences(input, 'c');
    expect(result.nodes.map(node => node.id).sort()).toEqual(['c', 'd', 's']);
    expect(result.edges.map(edge => [edge.source, edge.target, edge.type]).sort()).toEqual([
      ['c', 'd', 'equation'], ['c', 's', 'initial-condition'],
    ]);
    expect(result.edges.find(edge => edge.type === 'equation').contributionSign).toBe(1);
    expect(result.edges.find(edge => edge.type === 'initial-condition').contributionSign).toBeUndefined();
    const index = buildFocusedInfluenceIndex(input);
    expect(index.nodes.get('c').kind).toBe('constant');
    expect(result.nodes.find(node => node.id === 'd').expandable).toBe(true);
  });

  test('keeps shared branches once and drops unreachable expansions on collapse', () => {
    const input = { ...model, auxiliaries: [
      { id: 'root', name: 'Root', equation: '1' },
      { id: 'a', name: 'A', equation: 'Root' }, { id: 'b', name: 'B', equation: 'Root' },
      { id: 'shared', name: 'Shared', equation: 'A + B' },
      { id: 'deep', name: 'Deep', equation: 'Shared' },
    ] };
    const expanded = influences(input, 'root', ['a', 'b', 'shared']);
    expect(expanded.nodes.map(node => node.id).sort()).toEqual(['a', 'b', 'deep', 'root', 'shared']);
    expect(expanded.edges).toHaveLength(5);
    expect(influences(input, 'root', ['b', 'shared']).nodes.some(node => node.id === 'deep')).toBe(true);
    expect(influences(input, 'root', ['shared']).nodes.map(node => node.id).sort()).toEqual(['a', 'b', 'root']);
  });

  test('handles self references, multiple cycles and a table-function reference without duplicate nodes', () => {
    const input = { ...model, tableFunctions: [{ id: 'curve', name: 'Curve', xyData: [[0, 0], [1, 1]] }],
      auxiliaries: [{ id: 'a', name: 'A', equation: 'A + B + LOOKUP(Curve, TIME)' }, { id: 'b', name: 'B', equation: 'A' }] };
    const result = influences(input, 'curve', ['a', 'b']);
    expect(result.nodes.map(node => node.id).sort()).toEqual(['a', 'b', 'curve']);
    expect(result.edges.filter(edge => edge.cycle)).toHaveLength(3);
    expect(result.edges.find(edge => edge.source === 'curve').cycle).toBe(false);
  });

  test('reports unreadable equations rather than promising a complete set of consumers', () => {
    const input = { ...model, auxiliaries: [...model.auxiliaries, { id: 'bad', name: 'Broken', equation: 'Start + Missing' }] };
    const result = influences(input, 'c');
    expect(result.warnings).toContainEqual(expect.objectContaining({ variableId: 'bad', type: 'parse-error', message: expect.stringContaining('Influences may be incomplete') }));
    expect(result.edges.some(edge => edge.target === 'bad')).toBe(false);
  });

  test('retains known structural contributions when a stock initial equation is unreadable', () => {
    const input = { ...model, stocks: [{ ...model.stocks[0], initialEquation: 'Unknown' }] };
    const result = influences(input, 'f');
    expect(result.edges).toEqual([expect.objectContaining({ source: 'f', target: 's', type: 'outflow', contributionSign: -1 })]);
    expect(result.warnings.some(warning => warning.variableId === 's')).toBe(true);
    expect(influences(input, 's').edges).toEqual([]);
  });

  test('is deterministic, read-only, and returns null for an unknown target', () => {
    const before = JSON.stringify(model);
    const index = buildFocusedInfluenceIndex(model);
    expect(buildFocusedInfluenceGraph(index, 'unknown')).toBeNull();
    const result = buildFocusedInfluenceGraph(index, 'c');
    buildFocusedInfluenceGraph(index, 'c', ['d', 'f']);
    expect(buildFocusedInfluenceGraph(index, 'c')).toEqual(result);
    expect(JSON.stringify(model)).toBe(before);
  });
});

describe('buildSubModelBoundaryGraph', () => {
  const subModelModel = {
    subModels: [{ id: 'sm', name: 'Core' }],
    stocks: [{ id: 's', name: 'Inventory', initialEquation: 'Start', subModelId: 'sm' }],
    flows: [{ id: 'f', name: 'Sales', equation: '1', sourceStockId: 's', subModelId: 'sm' }],
    auxiliaries: [
      { id: 'd', name: 'Demand', equation: 'Sales' },
    ],
    constants: [{ id: 'c', name: 'Start', value: 100 }],
    tableFunctions: [],
  };

  test('returns a boundary view with direct upstream dependencies and downstream influences', () => {
    const graph = buildSubModelBoundaryGraph(subModelModel, 'sm');
    expect(graph.direction).toBe('boundary');
    expect(graph.nodes.some(n => n.id === 'sm' && n.kind === 'subModel')).toBe(true);
    // Only variables that directly cross the sub-model boundary appear.
    expect(graph.nodes.map(n => n.id).sort()).toEqual(['c', 'd', 'sm']);
    // Upstream: the constant feeding the stock's initial condition.
    expect(graph.edges.some(e => e.source === 'c' && e.target === 'sm')).toBe(true);
    // Downstream: the flow inside the sub-model feeds the outside auxiliary.
    expect(graph.edges.some(e => e.source === 'sm' && e.target === 'd')).toBe(true);
    // Internal edges and second-degree neighbours are hidden.
    expect(graph.edges.some(e => e.source === 's' && e.target === 'f')).toBe(false);
    expect(graph.nodes.some(n => n.id === 'm')).toBe(false);
  });

  test('uses the default influence index when none is supplied', () => {
    // This should not throw even though the index has no .edges property.
    expect(() => buildSubModelBoundaryGraph(subModelModel, 'sm')).not.toThrow();
  });
});

describe('equation polarity', () => {
  test('signs an equation edge only when the consumer equation fixes the direction', () => {
    const input = { ...model, auxiliaries: [
      { id: 'd', name: 'Demand', equation: 'Multiplier * Start' },
      { id: 'm', name: 'Multiplier', equation: '2' },
      { id: 'n', name: 'Net', equation: 'Demand - Multiplier' },
    ] };
    const edge = (source, target) => buildFocusedDependencyGraph(input, target).edges.find(e => e.source === source && e.target === target);
    expect(edge('d', 'n')).toMatchObject({ polarity: '+', contributionSign: 1 });
    expect(edge('m', 'n')).toMatchObject({ polarity: '-', contributionSign: -1 });
  });

  test('leaves the sign off when the equation cannot fix it', () => {
    const input = { ...model, auxiliaries: [{ id: 'd', name: 'Demand', equation: 'SIN(Start)' }] };
    const edge = buildFocusedDependencyGraph(input, 'd').edges.find(e => e.source === 'c' || e.source === 's');
    expect(edge).toBeDefined();
    expect(edge).not.toHaveProperty('polarity');
    expect(edge).not.toHaveProperty('contributionSign');
  });
});

describe('boundary view relationships', () => {
  const boundaryModel = {
    subModels: [{ id: 'sm', name: 'Core' }],
    stocks: [{ id: 's', name: 'Inventory', initialEquation: '10', subModelId: 'sm' }],
    flows: [{ id: 'f', name: 'Sales', equation: 'Price * 2', sourceStockId: 's', subModelId: 'sm' }],
    auxiliaries: [
      { id: 'a', name: 'Margin', equation: 'Price - Inventory', subModelId: 'sm' },
      { id: 'b', name: 'Cover', equation: 'Inventory / Price', subModelId: 'sm' },
      { id: 'p', name: 'Price', equation: '5 + Sales' },
    ],
    constants: [], tableFunctions: [],
  };

  test('several members reading one outside variable give one edge with a member count', () => {
    const graph = buildSubModelBoundaryGraph(boundaryModel, 'sm');
    const fromPrice = graph.edges.filter(e => e.source === 'p' && e.target === 'sm');
    expect(fromPrice).toHaveLength(1);
    expect(fromPrice[0].memberLinks).toBe(3);
    expect(new Set(graph.edges.map(e => e.id)).size).toBe(graph.edges.length);
  });

  test('a merged edge keeps its sign only when every member link agrees', () => {
    // Sales and Margin rise with Price, Cover falls with it.
    const mixed = buildSubModelBoundaryGraph(boundaryModel, 'sm').edges.find(e => e.source === 'p');
    expect(mixed).not.toHaveProperty('polarity');
    expect(mixed).not.toHaveProperty('contributionSign');
    const agreeing = { ...boundaryModel, auxiliaries: boundaryModel.auxiliaries.filter(v => v.id !== 'b') };
    expect(buildSubModelBoundaryGraph(agreeing, 'sm').edges.find(e => e.source === 'p'))
      .toMatchObject({ polarity: '+', contributionSign: 1, memberLinks: 2 });
  });
});

describe('expansion cap', () => {
  const names = Array.from({ length: 20 }, (_, i) => `input_${String(i + 1).padStart(2, '0')}`);
  const hubModel = {
    stocks: [], flows: [], tableFunctions: [], constants: [], causalLinks: [],
    auxiliaries: [
      { id: 'hub', name: 'Hub', equation: names.join(' + ') },
      ...names.map(name => ({ id: name, name, equation: '1' })),
      // Twenty readers, each reading the hub: the same hub seen from the other side.
      ...names.map(name => ({ id: `out_${name}`, name: `out_${name}`, equation: 'Hub' })),
    ],
  };

  test('a hub shows the first eight inputs by name, then one "Show 8 more" node', () => {
    const graph = buildFocusedDependencyGraph(hubModel, 'hub');
    const inputs = graph.nodes.filter(node => node.id.startsWith('input_')).map(node => node.id).sort();
    expect(inputs).toEqual(names.slice(0, 8));
    const more = graph.nodes.find(node => node.kind === 'more');
    expect(more).toMatchObject({ id: 'more:hub', name: 'Show 8 more', hidden: 12, anchorId: 'hub' });
    expect(graph.edges.find(edge => edge.source === 'more:hub')).toMatchObject({ target: 'hub', type: 'more' });
  });

  test('asking for more adds to the shown count until nothing is held back', () => {
    const sixteen = buildFocusedDependencyGraph(hubModel, 'hub', [], { shown: { hub: 16 } });
    expect(sixteen.nodes.filter(node => node.id.startsWith('input_'))).toHaveLength(16);
    expect(sixteen.nodes.find(node => node.kind === 'more')).toMatchObject({ name: 'Show 4 more', hidden: 4 });
    const all = buildFocusedDependencyGraph(hubModel, 'hub', [], { shown: { hub: 20 } });
    expect(all.nodes.some(node => node.kind === 'more')).toBe(false);
    expect(all.nodes.filter(node => node.id.startsWith('input_'))).toHaveLength(20);
  });

  test('a small variable with no cap-sized input list shows no more node', () => {
    const small = { ...hubModel, auxiliaries: [{ id: 'hub', name: 'Hub', equation: 'input_01 + input_02' }, ...hubModel.auxiliaries.slice(1, 3)] };
    expect(buildFocusedDependencyGraph(small, 'hub').nodes.some(node => node.kind === 'more')).toBe(false);
  });

  test('influences are capped the same way and keep the more node downstream', () => {
    const index = buildFocusedInfluenceIndex(hubModel);
    expect(index.outgoing.get('hub')).toHaveLength(20);
    const graph = buildFocusedInfluenceGraph(index, 'hub');
    expect(graph.nodes.filter(node => node.id.startsWith('out_'))).toHaveLength(8);
    expect(graph.nodes.find(node => node.kind === 'more')).toMatchObject({ name: 'Show 8 more', hidden: 12 });
    expect(graph.edges.find(edge => edge.target === 'more:hub')).toMatchObject({ source: 'hub', type: 'more' });
  });

  test('the more node sits on the side of the relationship it stands for', () => {
    const graph = buildFocusedDependencyGraph(hubModel, 'hub');
    const layout = layoutFocusedDependencies(graph);
    expect(layout.positions['more:hub'].x).toBeLessThan(layout.positions.hub.x);
    const influences = layoutFocusedDependencies(buildFocusedInfluenceGraph(buildFocusedInfluenceIndex(hubModel), 'hub'));
    expect(influences.positions['more:hub'].x).toBeGreaterThan(influences.positions.hub.x);
  });
});

