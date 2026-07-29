import { describe, test, expect } from 'vitest';
import { PATTERN_CATALOG } from '../../src/ui/visual-designer/patterns.js';
import { detectLoops } from '../../src/engine/loops.js';

// Matches VisualDesigner.jsx's own uid(prefix) shape: called with a prefix,
// returns a fresh id directly (not a factory).
function makeIdGen() {
  let n = 0;
  return prefix => `${prefix}_${n++}`;
}

describe('PATTERN_CATALOG', () => {
  test('has a reinforcing and a balancing entry', () => {
    const ids = PATTERN_CATALOG.map(p => p.id);
    expect(ids).toContain('reinforcing');
    expect(ids).toContain('balancing');
  });

  for (const pattern of PATTERN_CATALOG) {
    test(`${pattern.id}: build() returns two auxiliary nodes, positions for both, and two causal links`, () => {
      const { nodes, positions, causalLinks } = pattern.build({ x: 100, y: 100 }, makeIdGen());
      expect(nodes.length).toBe(2);
      for (const n of nodes) {
        expect(n).toMatchObject({ units: '', equation: '0', description: '' });
        expect(typeof n.name).toBe('string');
        expect(positions[n.id]).toEqual(expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }));
      }
      expect(causalLinks.length).toBe(2);
      const [id1, id2] = nodes.map(n => n.id);
      expect(causalLinks.some(l => l.fromId === id1 && l.toId === id2)).toBe(true);
      expect(causalLinks.some(l => l.fromId === id2 && l.toId === id1)).toBe(true);
    });
  }

  test('reinforcing pattern is detected as a reinforcing loop end-to-end', () => {
    const { nodes, causalLinks } = PATTERN_CATALOG.find(p => p.id === 'reinforcing').build({ x: 0, y: 0 }, makeIdGen());
    const model = { stocks: [], flows: [], auxiliaries: nodes, constants: [], causalLinks };
    const { reinforcing, balancing } = detectLoops(model);
    expect(reinforcing.length).toBeGreaterThan(0);
    expect(balancing.length).toBe(0);
  });

  test('balancing pattern is detected as a balancing loop end-to-end', () => {
    const { nodes, causalLinks } = PATTERN_CATALOG.find(p => p.id === 'balancing').build({ x: 0, y: 0 }, makeIdGen());
    const model = { stocks: [], flows: [], auxiliaries: nodes, constants: [], causalLinks };
    const { reinforcing, balancing } = detectLoops(model);
    expect(balancing.length).toBeGreaterThan(0);
  });

  test('two patterns built with the same idGen never collide on ids', () => {
    const gen = makeIdGen();
    const first = PATTERN_CATALOG[0].build({ x: 0, y: 0 }, gen);
    const second = PATTERN_CATALOG[1].build({ x: 0, y: 0 }, gen);
    const firstIds = first.nodes.map(n => n.id);
    const secondIds = second.nodes.map(n => n.id);
    expect(firstIds.some(id => secondIds.includes(id))).toBe(false);
  });
});
