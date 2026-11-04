import { describe, test, expect } from 'vitest';
import {
  GHOST_ID_PREFIX,
  isGhostNodeId,
  toGhostNodeId,
  ghostEntryIdFromNodeId,
  resolveVariableId,
  ghostableKind,
  legacyGhosts,
  buildGhostNodes,
  addGhostEntry,
  removeGhostEntry,
  cascadeDeleteGhostsForVariable,
  setGhostPosition,
  buildInstancesByVariableId,
  buildCollapsedContainerMap,
  resolveNearestInstancePair,
  primaryInstancesOnly,
} from '../../src/ui/visual-designer/ghosts.js';

const baseModel = {
  stocks: [{ id: 's1', name: 'Population' }],
  flows: [{ id: 'f1', name: 'growth', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1' }],
  constants: [{ id: 'c1', name: 'k', value: 5 }],
  tableFunctions: [{ id: 'tf1', name: 'lookup', inputVariableId: 'a1' }],
  annotations: [{ id: 'an1', text: 'note' }],
  causalLinks: [],
  graph: { nodes: { a1: { x: 0, y: 0 }, c1: { x: 100, y: 0 } }, ghosts: [] },
};

describe('explicit ghost creation policy', () => {
  test.each(['a1', 'c1', 'tf1'])('allows an explicit eligible ghost: %s', variableId => {
    const ghosts = addGhostEntry(baseModel, variableId, { x: 7, y: 11 }, () => 'new');
    expect(ghosts).toEqual([{ id: 'new', variableId, x: 7, y: 11 }]);
    expect(baseModel.graph.ghosts).toEqual([]);
  });

  test.each(['s1', 'f1', 'an1', 'missing'])('rejects creation without allocating an id: %s', variableId => {
    const existing = [{ id: 'old', variableId: 's1', x: 4, y: 8, metadata: { keep: true } }];
    const model = { ...baseModel, graph: { ghosts: existing } };
    expect(addGhostEntry(model, variableId, { x: 0, y: 0 }, () => { throw new Error('must not allocate'); })).toBe(existing);
    expect(model.graph.ghosts).toEqual(existing);
  });

  test('reports legacy stock and flow ghosts by name without rewriting them', () => {
    const ghosts = ['s1', 'f1', 'a1'].map(variableId => ({ id: `g-${variableId}`, variableId, x: 1, y: 2, note: 'keep' }));
    const model = { ...baseModel, graph: { ghosts } };
    expect(legacyGhosts(model).map(g => [g.name, g.kind])).toEqual([['Population', 'stock'], ['growth', 'flow']]);
    expect(model.graph.ghosts).toBe(ghosts);
    expect(ghosts.every(g => g.note === 'keep' && !g.kind)).toBe(true);
  });
});

describe('id namespacing', () => {
  test('GHOST_ID_PREFIX is the expected literal', () => {
    expect(GHOST_ID_PREFIX).toBe('ghost:');
  });

  test('toGhostNodeId prefixes the ghost entry id', () => {
    expect(toGhostNodeId('g1')).toBe('ghost:g1');
  });

  test('isGhostNodeId recognizes prefixed ids and rejects plain ones', () => {
    expect(isGhostNodeId('ghost:g1')).toBe(true);
    expect(isGhostNodeId('a1')).toBe(false);
    expect(isGhostNodeId(undefined)).toBe(false);
  });

  test('ghostEntryIdFromNodeId inverts toGhostNodeId', () => {
    expect(ghostEntryIdFromNodeId(toGhostNodeId('g1'))).toBe('g1');
  });

  test('ghostEntryIdFromNodeId passes a non-ghost id through unchanged', () => {
    expect(ghostEntryIdFromNodeId('a1')).toBe('a1');
  });

  test('a real variable id (VisualDesigner uid convention) can never collide with a ghost node id', () => {
    expect(isGhostNodeId('a_1234_0')).toBe(false);
  });
});

describe('resolveVariableId', () => {
  const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 10, y: 20 }] } };

  test('a ghost node id resolves to its underlying variableId', () => {
    expect(resolveVariableId(toGhostNodeId('g1'), model)).toBe('a1');
  });

  test('any other id passes through unchanged', () => {
    expect(resolveVariableId('a1', model)).toBe('a1');
    expect(resolveVariableId('s1', model)).toBe('s1');
  });

  test('a dangling ghost node id (entry missing) falls back to the node id itself rather than throwing', () => {
    expect(resolveVariableId(toGhostNodeId('missing'), model)).toBe(toGhostNodeId('missing'));
  });
});

describe('ghostableKind', () => {
  test('returns "auxiliary" for an auxiliary id', () => {
    expect(ghostableKind(baseModel, 'a1')).toBe('auxiliary');
  });

  test('returns "constant" for a constant id', () => {
    expect(ghostableKind(baseModel, 'c1')).toBe('constant');
  });

  test('returns "tableFunction" for a table function id', () => {
    expect(ghostableKind(baseModel, 'tf1')).toBe('tableFunction');
  });

  test('rejects new stock ghosts while legacy stock aliases remain renderable', () => {
    expect(ghostableKind(baseModel, 's1')).toBeNull();
  });

  test('returns null for a flow id — flows are not ghostable in v1', () => {
    expect(ghostableKind(baseModel, 'f1')).toBeNull();
  });

  test('returns null for an annotation id', () => {
    expect(ghostableKind(baseModel, 'an1')).toBeNull();
  });

  test('returns null for an id not present anywhere in the model', () => {
    expect(ghostableKind(baseModel, 'does-not-exist')).toBeNull();
  });
});

describe('buildGhostNodes', () => {
  test('builds one RF node per ghosts entry, carrying the real row data plus ghost metadata', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 50, y: 60 }] } };
    const nodes = buildGhostNodes(model);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({
      id: 'ghost:g1',
      type: 'auxiliary',
      position: { x: 50, y: 60 },
      data: { name: 'rate', equation: '0.1', isGhost: true, variableId: 'a1', ghostEntryId: 'g1' },
    });
  });

  test('absent model.graph.ghosts yields no nodes, not a crash', () => {
    const model = { ...baseModel, graph: { nodes: {} } };
    expect(buildGhostNodes(model)).toEqual([]);
  });

  test('skips (does not crash on) a dangling ghost entry whose variableId matches nothing', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'nope', x: 0, y: 0 }] } };
    expect(() => buildGhostNodes(model)).not.toThrow();
    expect(buildGhostNodes(model)).toEqual([]);
  });

  test('skips a ghost entry pointing at a non-ghostable (flow) id — scope enforcement', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'f1', x: 0, y: 0 }] } };
    expect(buildGhostNodes(model)).toEqual([]);
  });

  test('a stock ghost builds a stock-typed, value-only alias node (ADR-043)', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 's1', x: 10, y: 20 }] } };
    const [node] = buildGhostNodes(model);
    expect(node.id).toBe('ghost:g1');
    expect(node.type).toBe('stock');
    expect(node.position).toEqual({ x: 10, y: 20 });
    expect(node.data).toMatchObject({ name: 'Population', isGhost: true, valueOnly: true, variableId: 's1' });
  });

  test('a non-stock ghost is not marked value-only', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 0, y: 0 }] } };
    expect(buildGhostNodes(model)[0].data.valueOnly).toBe(false);
  });

  test('a ghost whose variable belongs to a COLLAPSED sub-model is hidden (same treatment as its primary)', () => {
    const model = {
      ...baseModel,
      auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1', subModelId: 'sm1' }],
      subModels: [{ id: 'sm1', name: 'Production' }],
      graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 50, y: 60 }] },
    };
    const nodes = buildGhostNodes(model, { collapsedSubModelIds: new Set(['sm1']) });
    expect(nodes).toHaveLength(1);
    expect(nodes[0].hidden).toBe(true);
  });

  test('zero-collapse invariant: omitting/emptying collapsedSubModelIds leaves the ghost visible', () => {
    const model = {
      ...baseModel,
      auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1', subModelId: 'sm1' }],
      subModels: [{ id: 'sm1', name: 'Production' }],
      graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 50, y: 60 }] },
    };
    expect(buildGhostNodes(model).find(n => n.id === 'ghost:g1').hidden).toBeUndefined();
    expect(buildGhostNodes(model, { collapsedSubModelIds: new Set() }).find(n => n.id === 'ghost:g1').hidden).toBeUndefined();
    // A ghost of a variable in a sub-model that is NOT collapsed stays visible too.
    expect(buildGhostNodes(model, { collapsedSubModelIds: new Set(['other']) }).find(n => n.id === 'ghost:g1').hidden).toBeUndefined();
  });

  test('a ghost of a non-member variable is never hidden even when some other sub-model is collapsed', () => {
    const model = {
      ...baseModel,
      graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 50, y: 60 }] },
    };
    const nodes = buildGhostNodes(model, { collapsedSubModelIds: new Set(['sm1']) });
    expect(nodes.find(n => n.id === 'ghost:g1').hidden).toBeUndefined();
  });
});

describe('addGhostEntry / removeGhostEntry / cascadeDeleteGhostsForVariable / setGhostPosition', () => {
  test('addGhostEntry appends a new entry with a generated id', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [] } };
    const ghosts = addGhostEntry(model, 'a1', { x: 10, y: 20 });
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]).toMatchObject({ variableId: 'a1', x: 10, y: 20 });
    expect(typeof ghosts[0].id).toBe('string');
    expect(ghosts[0].id.length).toBeGreaterThan(0);
  });

  test('addGhostEntry accepts an injected id generator', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [] } };
    const ghosts = addGhostEntry(model, 'a1', { x: 1, y: 2 }, () => 'fixed-id');
    expect(ghosts[0].id).toBe('fixed-id');
  });

  test('addGhostEntry does not mutate the original ghosts array', () => {
    const original = [];
    const model = { ...baseModel, graph: { nodes: {}, ghosts: original } };
    addGhostEntry(model, 'a1', { x: 1, y: 2 });
    expect(original).toEqual([]);
  });

  test('removeGhostEntry removes only the matching entry', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [
      { id: 'g1', variableId: 'a1', x: 0, y: 0 },
      { id: 'g2', variableId: 'c1', x: 0, y: 0 },
    ] } };
    const result = removeGhostEntry(model, 'g1');
    expect(result).toEqual([{ id: 'g2', variableId: 'c1', x: 0, y: 0 }]);
  });

  test('removeGhostEntry is a no-op (unchanged content) when the id is not found', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 0, y: 0 }] } };
    expect(removeGhostEntry(model, 'nope')).toEqual(model.graph.ghosts);
  });

  test('cascadeDeleteGhostsForVariable removes every entry referencing that variable', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [
      { id: 'g1', variableId: 'a1', x: 0, y: 0 },
      { id: 'g2', variableId: 'a1', x: 10, y: 10 },
      { id: 'g3', variableId: 'c1', x: 0, y: 0 },
    ] } };
    const result = cascadeDeleteGhostsForVariable(model, 'a1');
    expect(result).toEqual([{ id: 'g3', variableId: 'c1', x: 0, y: 0 }]);
  });

  test('setGhostPosition updates only the matching entry\'s x/y', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [
      { id: 'g1', variableId: 'a1', x: 0, y: 0 },
      { id: 'g2', variableId: 'c1', x: 5, y: 5 },
    ] } };
    const result = setGhostPosition(model, 'g1', { x: 99, y: 88 });
    expect(result).toEqual([
      { id: 'g1', variableId: 'a1', x: 99, y: 88 },
      { id: 'g2', variableId: 'c1', x: 5, y: 5 },
    ]);
  });
});

describe('buildInstancesByVariableId', () => {
  test('one primary node → one instance keyed by its own id', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [] } };
    const nodes = [{ id: 'a1', type: 'auxiliary', position: { x: 0, y: 0 } }];
    const map = buildInstancesByVariableId(nodes, model);
    expect(map.get('a1')).toEqual([{ nodeId: 'a1', cx: 42, cy: 42 }]); // auxiliary diameter 84 -> center offset 42
  });

  test('a primary plus a ghost of the same variable both appear under the same variableId', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 'a1', x: 200, y: 200 }] } };
    const nodes = [
      { id: 'a1', type: 'auxiliary', position: { x: 0, y: 0 } },
      { id: 'ghost:g1', type: 'auxiliary', position: { x: 200, y: 200 } },
    ];
    const map = buildInstancesByVariableId(nodes, model);
    expect(map.get('a1')).toHaveLength(2);
    expect(map.get('a1').map(i => i.nodeId).sort()).toEqual(['a1', 'ghost:g1'].sort());
  });

  test('annotations are skipped (no variableId)', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [] } };
    const nodes = [{ id: 'an1', type: 'annotation', position: { x: 0, y: 0 } }];
    const map = buildInstancesByVariableId(nodes, model);
    expect(map.size).toBe(0);
  });

  test('sub-model containers are skipped for their own entry (no variableId)', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [] } };
    const nodes = [{ id: 'subModel:sm1', type: 'subModel', position: { x: 0, y: 0 } }];
    const map = buildInstancesByVariableId(nodes, model);
    expect(map.size).toBe(0);
  });

  test('a member hidden by a collapsed sub-model redirects to the container center/id (ADR-024)', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [] } };
    const nodes = [
      { id: 'subModel:sm1', type: 'subModel', position: { x: 100, y: 100 }, measured: { width: 200, height: 100 } },
      { id: 'a1', type: 'auxiliary', position: { x: 999, y: 999 }, hidden: true }, // its own position is irrelevant once collapsed
    ];
    const containerIdByVariableId = new Map([['a1', 'subModel:sm1']]);
    const map = buildInstancesByVariableId(nodes, model, containerIdByVariableId);
    expect(map.get('a1')).toEqual([{ nodeId: 'subModel:sm1', cx: 200, cy: 150 }]); // container center: 100+200/2, 100+100/2
  });

  test('zero-collapse invariant: an undefined/empty containerIdByVariableId reproduces the exact pre-ADR-024 behavior', () => {
    const model = { ...baseModel, graph: { nodes: {}, ghosts: [] } };
    const nodes = [{ id: 'a1', type: 'auxiliary', position: { x: 0, y: 0 } }];
    expect(buildInstancesByVariableId(nodes, model)).toEqual(buildInstancesByVariableId(nodes, model, new Map()));
    expect(buildInstancesByVariableId(nodes, model).get('a1')).toEqual([{ nodeId: 'a1', cx: 42, cy: 42 }]);
  });
});

describe('buildCollapsedContainerMap', () => {
  test('no sub-models → empty map', () => {
    expect(buildCollapsedContainerMap({}).size).toBe(0);
  });

  test('a sub-model with members but not collapsed → empty map', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'sm1' }],
      subModels: [{ id: 'sm1', name: 'Production' }],
      graph: { subModelLayout: { sm1: { collapsed: false } } },
    };
    expect(buildCollapsedContainerMap(model).size).toBe(0);
  });

  test('a collapsed sub-model maps every member id to its container node id', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'sm1' }],
      flows: [{ id: 'f1', subModelId: 'sm1' }],
      auxiliaries: [{ id: 'a1', subModelId: 'other' }], // different sub-model — not collapsed
      constants: [{ id: 'c1' }], // no sub-model at all
      subModels: [{ id: 'sm1', name: 'Production' }, { id: 'other', name: 'Other' }],
      graph: { subModelLayout: { sm1: { collapsed: true }, other: { collapsed: false } } },
    };
    const map = buildCollapsedContainerMap(model);
    expect(map.get('s1')).toBe('subModel:sm1');
    expect(map.get('f1')).toBe('subModel:sm1');
    expect(map.has('a1')).toBe(false);
    expect(map.has('c1')).toBe(false);
  });

  test('a table-function member of a collapsed sub-model maps to its container too', () => {
    const model = {
      tableFunctions: [{ id: 'tf1', name: 'lookup', subModelId: 'sm1' }],
      subModels: [{ id: 'sm1', name: 'Production' }],
      graph: { subModelLayout: { sm1: { collapsed: true } } },
    };
    const map = buildCollapsedContainerMap(model);
    expect(map.get('tf1')).toBe('subModel:sm1');
  });
});

describe('resolveNearestInstancePair', () => {
  test('zero-ghost invariant: with only primary instances on both ends, resolves exactly to the primary ids', () => {
    const instances = new Map([
      ['a1', [{ nodeId: 'a1', cx: 0, cy: 0 }]],
      ['f1', [{ nodeId: 'f1', cx: 500, cy: 500 }]],
    ]);
    expect(resolveNearestInstancePair('a1', 'f1', instances)).toEqual({ sourceNodeId: 'a1', targetNodeId: 'f1' });
  });

  test('zero-ghost invariant holds even when the map has no entry at all for one side (defensive fallback)', () => {
    const instances = new Map();
    expect(resolveNearestInstancePair('a1', 'f1', instances)).toEqual({ sourceNodeId: 'a1', targetNodeId: 'f1' });
  });

  test('picks the nearest cross-pair by Euclidean distance when the target has a ghost', () => {
    const instances = new Map([
      ['a1', [{ nodeId: 'a1', cx: 0, cy: 0 }]],
      ['c1', [
        { nodeId: 'c1', cx: 1000, cy: 1000 },       // primary, far away
        { nodeId: 'ghost:g1', cx: 10, cy: 0 },       // ghost, close to a1
      ]],
    ]);
    expect(resolveNearestInstancePair('a1', 'c1', instances)).toEqual({ sourceNodeId: 'a1', targetNodeId: 'ghost:g1' });
  });

  test('picks the nearest cross-pair when the source has a ghost', () => {
    const instances = new Map([
      ['a1', [
        { nodeId: 'a1', cx: 1000, cy: 1000 },
        { nodeId: 'ghost:g1', cx: 0, cy: 0 },
      ]],
      ['c1', [{ nodeId: 'c1', cx: 5, cy: 0 }]],
    ]);
    expect(resolveNearestInstancePair('a1', 'c1', instances)).toEqual({ sourceNodeId: 'ghost:g1', targetNodeId: 'c1' });
  });

  test('ties break deterministically toward the primary instance', () => {
    // Two source instances equidistant from the single target — primary wins.
    const instances = new Map([
      ['a1', [
        { nodeId: 'a1', cx: 0, cy: 10 },
        { nodeId: 'ghost:g1', cx: 0, cy: -10 },
      ]],
      ['c1', [{ nodeId: 'c1', cx: 0, cy: 0 }]],
    ]);
    expect(resolveNearestInstancePair('a1', 'c1', instances)).toEqual({ sourceNodeId: 'a1', targetNodeId: 'c1' });
  });

  test('ties among non-primary candidates break toward array order', () => {
    const instances = new Map([
      ['a1', [{ nodeId: 'a1', cx: 500, cy: 500 }]], // far, not a tie contender
      ['c1', [
        { nodeId: 'ghost:g1', cx: 0, cy: 10 },
        { nodeId: 'ghost:g2', cx: 0, cy: -10 },
      ]],
    ]);
    // Neither target candidate is the primary ('c1'), so both have the same
    // primaryScore — falls back to array order (g1 before g2).
    const instances2 = new Map([
      ['a1', [{ nodeId: 'ghost:gsrc', cx: 0, cy: 0 }]],
      ['c1', instances.get('c1')],
    ]);
    expect(resolveNearestInstancePair('a1', 'c1', instances2)).toEqual({ sourceNodeId: 'ghost:gsrc', targetNodeId: 'ghost:g1' });
  });
});

describe('primaryInstancesOnly (ADR-043 pipe rule)', () => {
  const nodes = [
    { id: 's1', type: 'stock', position: { x: 0, y: 0 } },
    { id: 'f1', type: 'flow', position: { x: 400, y: 0 } },
    { id: 'ghost:g1', type: 'stock', position: { x: 380, y: 0 } },
  ];
  const model = { ...baseModel, graph: { nodes: {}, ghosts: [{ id: 'g1', variableId: 's1', x: 380, y: 0 }] } };
  const instances = buildInstancesByVariableId(nodes, model);

  test('a pipe resolved through primaries only stays on the real stock even with a nearer alias', () => {
    // Through the full map, the nearer alias would win.
    expect(resolveNearestInstancePair('f1', 's1', instances).targetNodeId).toBe('ghost:g1');
    expect(resolveNearestInstancePair('f1', 's1', primaryInstancesOnly(instances))).toEqual({ sourceNodeId: 'f1', targetNodeId: 's1' });
  });

  test('keeps every primary and drops only ghost placements', () => {
    const primaries = primaryInstancesOnly(instances);
    expect(primaries.get('s1').map(i => i.nodeId)).toEqual(['s1']);
    expect(primaries.get('f1').map(i => i.nodeId)).toEqual(['f1']);
  });

  test('keeps a collapsed container instance (not a ghost)', () => {
    const map = new Map([['s1', [{ nodeId: 'subModel:sm1', cx: 0, cy: 0 }, { nodeId: 'ghost:g1', cx: 5, cy: 5 }]]]);
    expect(primaryInstancesOnly(map).get('s1')).toEqual([{ nodeId: 'subModel:sm1', cx: 0, cy: 0 }]);
  });
});

import { describeGhostsOf } from '../../src/ui/visual-designer/ghosts.js';

describe('describeGhostsOf', () => {
  const model = {
    stocks: [{ id: 's1', name: 'Population' }], flows: [],
    auxiliaries: [{ id: 'a1', name: 'rate' }, { id: 'a2', name: 'other' }],
    constants: [], tableFunctions: [],
    graph: {
      nodes: { s1: { x: 0, y: 0 }, a1: { x: 500, y: 500 }, a2: { x: 900, y: 0 } },
      ghosts: [{ id: 'g1', variableId: 'a1', x: 10, y: 10 }, { id: 'g2', variableId: 'a1', x: 880, y: 20 }],
    },
  };
  test('lists each ghost with its nearest other node', () => {
    const rows = describeGhostsOf(model, 'a1');
    expect(rows.map(r => [r.nodeId, r.near])).toEqual([['ghost:g1', 'Population'], ['ghost:g2', 'other']]);
  });
  test('a variable without ghosts gives nothing', () => {
    expect(describeGhostsOf(model, 'a2')).toEqual([]);
  });
});
