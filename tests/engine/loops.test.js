import { describe, test, expect } from 'vitest';
import { detectLoops } from '../../src/engine/loops.js';

function model(causalLinks, stocks = [], flows = [], auxiliaries = []) {
  return { stocks, flows, auxiliaries, constants: [], causalLinks };
}

describe('detectLoops', () => {
  test('simple two-node cycle with positive link → Reinforcing', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length).toBeGreaterThan(0);
    expect(balancing.length).toBe(0);
  });

  test('simple two-node cycle with negative link → Balancing', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '-' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(balancing.length).toBeGreaterThan(0);
  });

  test('three-node cycle with two negatives → Reinforcing (even count)', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '-' },
      { id: 'c2', fromId: 'b', toId: 'c', polarity: '-' },
      { id: 'c3', fromId: 'c', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    const { reinforcing } = detectLoops(m);
    expect(reinforcing.length).toBeGreaterThan(0);
  });

  test('three-node cycle with one negative → Balancing', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'c', polarity: '-' },
      { id: 'c3', fromId: 'c', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    const { balancing } = detectLoops(m);
    expect(balancing.length).toBeGreaterThan(0);
  });

  test('no cycles → both arrays empty', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length).toBe(0);
    expect(balancing.length).toBe(0);
  });

  test('a simple two-node cycle is reported exactly once, not once per starting node', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length).toBe(1);
    expect(balancing.length).toBe(0);
  });

  test('SIR-shaped graph (stocks with no incoming edges + a shared hub) reports exactly the 3 real loops, not one per DFS restart', () => {
    // susceptible/beta/gamma have no incoming edges (pure sources, can't be
    // part of any cycle) -- restarting DFS from every node used to
    // rediscover each real cycle once per node it passes through before
    // finding it, e.g. the 5-node loop got reported up to 5 times.
    const m = {
      stocks: [{ id: 's1', name: 'susceptible' }, { id: 's2', name: 'infected' }, { id: 's3', name: 'recovered' }],
      flows: [
        { id: 'f1', name: 'infection_rate', sourceStockId: 's1', destStockId: 's2' },
        { id: 'f2', name: 'recovery_rate', sourceStockId: 's2', destStockId: 's3' },
      ],
      auxiliaries: [{ id: 'a1', name: 'total_population' }],
      constants: [{ id: 'c1', name: 'beta' }, { id: 'c2', name: 'gamma' }],
      causalLinks: [
        { id: 'cl1', fromId: 'c1', toId: 'f1', polarity: '+' },
        { id: 'cl2', fromId: 's2', toId: 'f1', polarity: '+' },
        { id: 'cl3', fromId: 'a1', toId: 'f1', polarity: '+' },
        { id: 'cl4', fromId: 'c2', toId: 'f2', polarity: '+' },
        { id: 'cl5', fromId: 's1', toId: 'a1', polarity: '+' },
        { id: 'cl6', fromId: 's2', toId: 'a1', polarity: '+' },
        { id: 'cl7', fromId: 's3', toId: 'a1', polarity: '+' },
      ],
    };
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length + balancing.length).toBe(3);
  });

  test('linkIds on a loop match the causal link ids that form it', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ],
      [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing } = detectLoops(m);
    expect(reinforcing[0].linkIds.sort()).toEqual(['c1', 'c2']);
  });

  test('linkIds include synthetic __pipe__ ids for implicit stock→flow→stock edges', () => {
    const m = {
      stocks: [{ id: 's1', name: 'S1' }, { id: 's2', name: 'S2' }],
      flows: [{ id: 'f1', name: 'F1', sourceStockId: 's1', destStockId: 's2' }],
      auxiliaries: [],
      constants: [],
      causalLinks: [
        { id: 'cl1', fromId: 's2', toId: 'f1', polarity: '+' },
      ],
    };
    const { reinforcing } = detectLoops(m);
    expect(reinforcing.length).toBe(1);
    expect(reinforcing[0].linkIds).toContain('cl1');
    expect(reinforcing[0].linkIds).toContain('__pipe__f1__out');
  });

  test('stableId is deterministic regardless of link declaration order', () => {
    const a = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const b = model([
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    expect(detectLoops(a).reinforcing[0].stableId).toBe(detectLoops(b).reinforcing[0].stableId);
  });

  test('stableId changes if the loop\'s own link membership changes', () => {
    const before = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const after = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c3', fromId: 'b', toId: 'a', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    expect(detectLoops(before).reinforcing[0].stableId).not.toBe(detectLoops(after).reinforcing[0].stableId);
  });

  test('stableId is unaffected by an unrelated loop elsewhere in the model', () => {
    const withoutExtra = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const withExtra = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
      { id: 'c3', fromId: 'x', toId: 'y', polarity: '+' },
      { id: 'c4', fromId: 'y', toId: 'x', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'x', name: 'X' }, { id: 'y', name: 'Y' }]);
    const original = detectLoops(withoutExtra).reinforcing[0];
    const stillThere = detectLoops(withExtra).reinforcing.find(l => l.stableId === original.stableId);
    expect(stillThere).toBeDefined();
  });

  test('outflow whose rate depends on its source stock → balancing loop', () => {
    const m = {
      stocks: [{ id: 's1', name: 'deer_population' }],
      flows: [{ id: 'f1', name: 'natural_deaths', sourceStockId: 's1', equation: 'deer_population / average_lifespan' }],
      auxiliaries: [{ id: 'a1', name: 'average_lifespan' }],
      constants: [],
      causalLinks: [],
    };
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length).toBe(0);
    expect(balancing.length).toBe(1);
    expect(balancing[0].nodeIds).toContain('s1');
    expect(balancing[0].nodeIds).toContain('f1');
  });

  test('outflow whose rate does not depend on its source stock → no loop', () => {
    const m = {
      stocks: [{ id: 's1', name: 'deer_population' }],
      flows: [{ id: 'f1', name: 'predation_deaths', sourceStockId: 's1', equation: 'predator_count * kills_per_predator' }],
      auxiliaries: [{ id: 'a1', name: 'predator_count' }, { id: 'a2', name: 'kills_per_predator' }],
      constants: [],
      causalLinks: [],
    };
    const { reinforcing, balancing } = detectLoops(m);
    expect(reinforcing.length).toBe(0);
    expect(balancing.length).toBe(0);
  });
});

// CR-12 (4B/ADR-034): parallel-edge classification correctness + edge-set
// (not node-set) dedup.
describe('detectLoops — CR-12 fixes', () => {
  test('a parallel stock→flow pair (implicit positive pipe edge + an explicit negative causal link) classifies by the causal link, not the pipe', () => {
    const m = {
      stocks: [{ id: 's1', name: 'inventory' }],
      // The flow's own rate references its dest stock, closing a loop —
      // and there's ALSO an explicit user-drawn s1->f1 causal link with a
      // NEGATIVE polarity sitting in parallel with the always-positive
      // implicit pipe edge (source stock -> flow) for the exact same
      // (from, to) pair. The old `.find()` approach risked resolving to
      // whichever edge happened to come first in adjacency-build order;
      // this test pins that the explicit link's own polarity is what
      // actually gets counted.
      flows: [{ id: 'f1', name: 'reorder', sourceStockId: null, destStockId: 's1', equation: '10 - target_gap' }],
      auxiliaries: [{ id: 'a1', name: 'target_gap', equation: 'inventory' }],
      constants: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'f1', polarity: '-' }],
    };
    const { reinforcing, balancing } = detectLoops(m);
    // s1 -> f1 (explicit, '-') -> s1 (implicit pipe __out, always positive):
    // one negative link in the cycle -> Balancing.
    expect(balancing.length).toBe(1);
    expect(reinforcing.length).toBe(0);
    expect(balancing[0].linkIds).toContain('cl1');
  });

  test('two distinct elementary cycles sharing the exact same node set are BOTH reported, not collapsed to one (the CR-12 dedup fix)', () => {
    // Two parallel A->B edges (c1, c2) plus one B->A edge (c3) form two
    // distinct elementary cycles, both over node set {A,B}: [c1,c3] and
    // [c2,c3] — "two different feedback paths between the same
    // variables", the review's own framing. Old node-set dedup collapsed
    // every cycle touching {A,B} into whichever one DFS discovery order
    // kept; both are real, independently meaningful loops (e.g. two
    // different policies both feeding into the same balancing response).
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c3', fromId: 'b', toId: 'a', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(balancing.length).toBe(0);
    expect(reinforcing.length).toBe(2);
    const edgeSets = reinforcing.map(l => l.linkIds.slice().sort().join('|'));
    expect(new Set(edgeSets).size).toBe(2); // genuinely distinct — neither collapsed into the other
    expect(edgeSets).toContain(['c1', 'c3'].sort().join('|'));
    expect(edgeSets).toContain(['c2', 'c3'].sort().join('|'));
  });

  // Pins the module header's documented residual limitation (not
  // Johnson's algorithm — see loops.js) rather than leaving it as
  // unverified prose: a directed triangle laid out in BOTH rotational
  // directions over the same 3 nodes has 5 real elementary cycles (two
  // 3-node triangles + three 2-node sub-cycles), but this DFS-per-start
  // approach only ever finds 4 of them — the second triangle's cycle is
  // masked because, by the time any start node's traversal would reach it,
  // `visited` has already closed off the alternate branch. If a future
  // change (e.g. adopting Johnson's algorithm) fixes this, this test's
  // count should rise to 5 — update it deliberately, not by surprise.
  test('a fully bidirectional 3-node triangle finds 4 of its 5 real elementary cycles (documented enumeration gap, not a regression)', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'c', polarity: '+' },
      { id: 'c3', fromId: 'c', toId: 'a', polarity: '+' },
      { id: 'c4', fromId: 'a', toId: 'c', polarity: '+' },
      { id: 'c5', fromId: 'c', toId: 'b', polarity: '+' },
      { id: 'c6', fromId: 'b', toId: 'a', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    const { reinforcing, balancing } = detectLoops(m);
    expect(balancing.length).toBe(0);
    expect(reinforcing.length).toBe(4);
  });

  // "No backingLinks migration needed" claim (loops.js module header):
  // for the ordinary case of exactly ONE elementary cycle per node set —
  // the overwhelming majority of real SD models, and every one of this
  // file's other 14 pre-existing cases (all still pass unmodified) — the
  // edge-based dedup change is a complete no-op: a loop's stableId is
  // purely a function of its OWN edges, so nothing here can move it.
  test('a loop with no node-set collision gets the exact same stableId shape as always (linkIds sorted, joined)', () => {
    const m = model([
      { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
      { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
    ], [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const { reinforcing } = detectLoops(m);
    expect(reinforcing).toHaveLength(1);
    expect(reinforcing[0].stableId).toBe('c1|c2');
  });
});
