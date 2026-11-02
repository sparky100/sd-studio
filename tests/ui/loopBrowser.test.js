import { expect, test } from 'vitest';
import { namedMechanisms, exploreLoopsThrough } from '../../src/ui/shared/loopBrowser.js';
import { detectLoops } from '../../src/engine/loops.js';
import { enumerateElementaryCycles } from '../../src/engine/cycles.js';
import covid from '../fixtures/covid-seir-distancing.json';

test('targeted enumeration spends its cap only on cycles through the selected node', () => {
  const nodes = ['a', 'b', 'c', 'target', 'd'];
  const adj = { a: [{ to: 'b' }, { to: 'c' }], b: [{ to: 'a' }, { to: 'c' }], c: [{ to: 'a' }, { to: 'b' }], target: [{ to: 'd' }], d: [{ to: 'target' }] };
  const found = enumerateElementaryCycles(nodes, adj, { throughNodeId: 'target', maxCycles: 2 });
  expect(found.cycles.map(c => c.nodeIds)).toEqual([['target', 'd']]);
  expect(found.truncated).toBe(false);
  expect(enumerateElementaryCycles(nodes, adj, { throughNodeId: 'missing' }).cycles).toEqual([]);
});

test('every named covid cycle can be recovered directly without the global catalogue', () => {
  const result = detectLoops(covid), loops = [...result.reinforcing, ...result.balancing];
  const m = { ...covid, loopNames: Object.fromEntries(loops.map(l => [l.stableId, `Mechanism ${l.label}`])) };
  const resolved = namedMechanisms(m);
  expect(resolved).toHaveLength(loops.length);
  for (const loop of loops) {
    const hit = resolved.find(l => l.stableId === loop.stableId);
    expect(hit.unavailable).not.toBe(true);
    expect(new Set(hit.nodeIds)).toEqual(new Set(loop.nodeIds));
    expect(hit.type).toBe(loop.type);
    expect(hit.polarityUncertain).toBe(loop.polarityUncertain);
  }
});

test('targeted paths agree with catalogue membership, and do not include constants or initialization', () => {
  const result = detectLoops(covid), loops = [...result.reinforcing, ...result.balancing];
  const target = covid.stocks[0].id;
  const explored = exploreLoopsThrough(covid, target, 100);
  expect(new Set(explored.loops.map(l => l.stableId))).toEqual(new Set(loops.filter(l => l.nodeIds.includes(target)).map(l => l.stableId)));
  const m = { stocks: [{ id: 's', name: 'Stock', initialEquation: 'Goal' }], flows: [], auxiliaries: [{ id: 'g', name: 'Goal', equation: 'Stock' }], constants: [] };
  expect(exploreLoopsThrough(m, 's').loops).toEqual([]);
  expect(namedMechanisms({ ...m, loopNames: { deleted: 'Original mechanism' } })[0]).toMatchObject({ mechanismName: 'Original mechanism', unavailable: true });
});
