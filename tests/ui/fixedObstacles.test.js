import { test, expect } from 'vitest';
import { avoidPinnedObstacles, pinnedConflicts, modelLayoutNodes, nearestClearBox, PIN_CLEARANCE } from '../../src/ui/visual-designer/fixedObstacles.js';
import { computeSDAwareLayout } from '../../src/ui/visual-designer/laneLayout.js';
import { ensureImportedModelLayout } from '../../src/ui/visual-designer/layoutPipeline.js';
import { nodeDim } from '../../src/ui/visual-designer/autoLayout.js';

const node = (id, x, y, width = 100, height = 60) => ({ id, type: 'auxiliary', position: { x, y }, measured: { width, height } });

test('fractional contact advances beyond a blocker instead of returning an overlapping candidate', () => {
  const start = { x: 1, y: 500, width: 83.39, height: 60 };
  const obstacle = { x: 0, y: 0, width: 1000, height: 1000 };
  const result = nearestClearBox(start, [obstacle], 48);
  expect(result.x).toBeLessThan(0);
  // Exact subtraction/addition rounds -131.39 + 83.39 + 48 above zero.
  expect(result.x + result.width + 48).toBeLessThanOrEqual(obstacle.x);
  expect(nearestClearBox(start, [obstacle], 48)).toEqual(result);
});
function overlap(a, b, margin = 0) {
  return a.position.x < b.position.x + b.measured.width + margin && a.position.x + a.measured.width + margin > b.position.x
    && a.position.y < b.position.y + b.measured.height + margin && a.position.y + a.measured.height + margin > b.position.y;
}

test('measured fixed obstacles get clearance; pins never move or appear in layout output', () => {
  const nodes = [node('pin', 0, 0, 420, 200), node('move', 50, 50), node('other', 0, 250)];
  const positions = { pin: { x: 900, y: 900 }, move: { x: 50, y: 50 }, other: { x: 0, y: 250 } };
  const output = avoidPinnedObstacles(positions, nodes, new Set(['pin']));
  expect(output.pin).toBeUndefined();
  const moved = { ...nodes[1], position: output.move };
  expect(overlap(moved, nodes[0], PIN_CLEARANCE)).toBe(false);
  expect(overlap(moved, nodes[2], PIN_CLEARANCE)).toBe(false);
  expect(output.other).toEqual(positions.other);
  expect(nodes[0].position).toEqual({ x: 0, y: 0 });
  expect(avoidPinnedObstacles(positions, nodes, new Set(['pin']))).toEqual(output);
});

test('fixed conflicts are preserved and reported, while unpinned nodes escape both', () => {
  const nodes = [node('p1', 0, 0), node('p2', 20, 20), node('move', 30, 30)];
  const before = structuredClone(nodes);
  const pins = new Set(['p1', 'p2']);
  expect(pinnedConflicts(nodes, pins)).toEqual([['p1', 'p2']]);
  const output = avoidPinnedObstacles({ move: nodes[2].position }, nodes, pins);
  for (const fixed of nodes.slice(0, 2)) expect(overlap({ ...nodes[2], position: output.move }, fixed, PIN_CLEARANCE)).toBe(false);
  expect(nodes).toEqual(before);
});

test('pinned ghost obstacles use their instance position and do not freeze the source', () => {
  const model = { auxiliaries: [{ id: 'a' }], graph: { nodes: { a: { x: 50, y: 50 } }, ghosts: [{ id: 'g', variableId: 'a', x: 50, y: 50 }] } };
  const nodes = modelLayoutNodes(model);
  const output = avoidPinnedObstacles({ a: { x: 50, y: 50 } }, nodes, new Set(['ghost:g']));
  expect(output.a).not.toEqual(model.graph.nodes.a);
  expect(model.graph.ghosts[0]).toEqual({ id: 'g', variableId: 'a', x: 50, y: 50 });
});

test('satellite row footprint is reserved on pinned consumers', () => {
  const model = { auxiliaries: [{ id: 'a' }, { id: 'b' }], constants: [{ id: 'c1' }, { id: 'c2' }],
    graph: { nodes: { a: { x: 0, y: 0 }, b: { x: 0, y: 80 } } } };
  const nodes = modelLayoutNodes(model, { satelliteByConstantId: new Map([['c1', 'a'], ['c2', 'a']]) });
  const positions = avoidPinnedObstacles({ b: { x: 0, y: 80 } }, nodes, new Set(['a']));
  expect(positions.b).not.toEqual({ x: 0, y: 80 });
});

test('a group with pinned primary members is anchored rather than translated with other lanes', () => {
  const model = { stocks: [{ id: 's', subModelId: 'fixed' }, { id: 'other', subModelId: 'other' }],
    auxiliaries: [{ id: 'a', subModelId: 'fixed', equation: '1' }], flows: [], constants: [], tableFunctions: [], causalLinks: [],
    subModels: [{ id: 'other', name: 'First' }, { id: 'fixed', name: 'Fixed' }],
    graph: { nodes: { s: { x: 2000, y: 2000 }, a: { x: 2000, y: 1800 }, other: { x: -1000, y: -1000 } }, pinnedIds: ['s'] } };
  const opts = { existingPositions: model.graph.nodes, pinnedIds: new Set(['s']) };
  const whole = computeSDAwareLayout(model, opts);
  const local = computeSDAwareLayout(model, { ...opts, onlySubModelId: 'fixed' });
  expect(whole.a).toEqual(local.a);
  expect(whole.s).toBeUndefined();
  expect(model.graph.pinnedIds).toEqual(['s']);
});

test('automatic initial/backfill layout preserves pins without creating new ones', () => {
  const model = { stocks: [{ id: 's' }], auxiliaries: [{ id: 'a', equation: '1' }], flows: [], constants: [], tableFunctions: [],
    graph: { nodes: { s: { x: 0, y: 0 } }, pinnedIds: ['s'] } };
  const output = ensureImportedModelLayout(model);
  expect(output.graph.pinnedIds).toBe(model.graph.pinnedIds);
  expect(output.graph.nodes.s).toEqual({ x: 0, y: 0 });
  expect(output.graph.ghosts).toBeUndefined();
  expect(ensureImportedModelLayout({ ...model, graph: { nodes: {} } }).graph.pinnedIds).toBeUndefined();
});

test('the lane layout avoids a pinned primary at the otherwise computed auxiliary position', () => {
  const model = { stocks: [{ id: 's' }], auxiliaries: [{ id: 'a', equation: '1' }], flows: [], constants: [], tableFunctions: [], causalLinks: [] };
  const free = computeSDAwareLayout(model);
  const existingPositions = { s: free.a, a: free.a };
  const result = computeSDAwareLayout(model, { existingPositions, pinnedIds: new Set(['s']) });
  const a = { id: 'a', position: result.a, measured: nodeDim('auxiliary') };
  const fixed = { id: 's', position: existingPositions.s, measured: nodeDim('stock') };
  expect(overlap(a, fixed, PIN_CLEARANCE)).toBe(false);
  expect(result.s).toBeUndefined();
  const saved = { ...model, graph: { nodes: existingPositions, pinnedIds: ['s'] } };
  expect(computeSDAwareLayout(saved)).toEqual(result);
});
