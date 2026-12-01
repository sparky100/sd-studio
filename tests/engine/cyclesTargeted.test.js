import { expect, test } from 'vitest';
import { enumerateElementaryCycles } from '../../src/engine/cycles.js';

test('targeted searches recover exactly the cycles through each root on a dense graph', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e', 'f'];
  const adj = Object.fromEntries(nodes.map(from => [from, nodes.filter(to => to !== from).map(to => ({ to, id: `${from}>${to}` }))]));
  const key = cycle => cycle.edges.map(e => e.id).sort().join('|');
  const full = enumerateElementaryCycles(nodes, adj);
  for (const root of nodes) {
    const targeted = enumerateElementaryCycles(nodes, adj, { throughNodeId: root });
    expect(new Set(targeted.cycles.map(key))).toEqual(new Set(full.cycles.filter(c => c.nodeIds.includes(root)).map(key)));
    expect(targeted.cycles.every(c => c.nodeIds[0] === root)).toBe(true);
    expect(targeted.truncated).toBe(false);
  }
  expect(nodes).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
});

test('a targeted cap is bounded without including unrelated circuits', () => {
  const nodes = ['a', 'b', 'c'];
  const adj = Object.fromEntries(nodes.map(from => [from, nodes.filter(to => to !== from).map(to => ({ to }))]));
  const result = enumerateElementaryCycles(nodes, adj, { throughNodeId: 'c', maxCycles: 2 });
  expect(result.cycles).toHaveLength(2);
  expect(result.truncated).toBe(true);
  expect(result.cycles.every(c => c.nodeIds.includes('c'))).toBe(true);
});

test('a root with no return path has no circuits even if other nodes cycle', () => {
  const result = enumerateElementaryCycles(['a', 'b', 'root'], { a: [{ to: 'b' }], b: [{ to: 'a' }], root: [{ to: 'a' }] }, { throughNodeId: 'root' });
  expect(result).toEqual({ cycles: [], truncated: false, truncatedBy: null, groups: null });
});
