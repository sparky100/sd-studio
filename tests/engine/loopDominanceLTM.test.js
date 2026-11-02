// Regression tests for the loop-dominance fixes: complete loop enumeration
// (Johnson) and Loops-That-Matter scoring. Fixtures:
//  - sir-minimal.json: the minimal SIR from the bug report (Euler, dt 0.25)
//  - covid-seir-distancing.json: the COVID-19 SEIR model with distancing and
//    vaccination (RK4); networkx simple_cycles on its variable graph finds 37
//    elementary loops.
import { describe, test, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildModel } from '../../src/engine/index.js';
import { detectLoops } from '../../src/engine/loops.js';
import { enumerateElementaryCycles } from '../../src/engine/cycles.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';
import { rankLoops, dominancePeriods } from '../../src/engine/loopDominanceSummary.js';

const fixture = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

function run(model, overrides = {}) {
  const d = model.experimentDefaults;
  return buildModel(model, {
    stopTime: d.stopTime, dt: d.dt, startTime: d.startTime, integrationMethod: d.integrationMethod,
    seed: 1, warmupPeriod: 0, stochasticTerms: false, outputVariables: [], ...overrides,
  }).run();
}
const key = (dom, loop) => loop.nodeNames.join('>');
const loopNamed = (dom, chain) => dom.loops.find(l => l.nodeNames.join('>') === chain);
const intervalAt = (dom, timeEnd) => dom.intervals.find(iv => Math.abs(iv.timeEnd - timeEnd) < 1e-9);
const signed = (dom, iv, chain) => iv.shares.find(s => s.loopId === loopNamed(dom, chain).id).signedShare;

// ── Enumeration ───────────────────────────────────────────────────────────

describe('enumerateElementaryCycles — Johnson, checked against brute force', () => {
  function bruteForce(n, edges) {
    const adj = Array.from({ length: n }, () => []);
    edges.forEach(([a, b], i) => adj[a].push({ to: b, i }));
    const found = new Set();
    const dfs = (s, v, path, used) => {
      for (const { to, i } of adj[v]) {
        if (to === s) found.add([...used, i].sort((x, y) => x - y).join(','));
        else if (to > s && !path.includes(to)) dfs(s, to, [...path, to], [...used, i]);
      }
    };
    for (let s = 0; s < n; s++) dfs(s, s, [s], []);
    return found;
  }

  test('random graphs (with parallel edges and self-loops): same cycle set as brute force', () => {
    let seed = 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let trial = 0; trial < 60; trial++) {
      const n = 3 + Math.floor(rnd() * 5);
      const edges = [];
      const m = Math.floor(rnd() * n * 2.5) + 2;
      for (let k = 0; k < m; k++) edges.push([Math.floor(rnd() * n), Math.floor(rnd() * n)]);
      const ids = Array.from({ length: n }, (_, i) => `n${i}`);
      const adj = Object.fromEntries(ids.map(id => [id, []]));
      edges.forEach(([a, b], i) => adj[ids[a]].push({ to: ids[b], i }));
      const { cycles, truncated } = enumerateElementaryCycles(ids, adj);
      expect(truncated).toBe(false);
      const got = new Set(cycles.map(c => c.edges.map(e => e.i).sort((x, y) => x - y).join(',')));
      expect(cycles.length).toBe(got.size); // none reported twice
      expect(got).toEqual(bruteForce(n, edges));
    }
  });

  test('the cap is explicit: stops, flags truncated, never claims completeness', () => {
    // complete digraph on 6 nodes has 409 elementary cycles
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const adj = Object.fromEntries(ids.map(x => [x, ids.filter(y => y !== x).map(y => ({ to: y }))]));
    expect(enumerateElementaryCycles(ids, adj).cycles.length).toBe(409);
    const capped = enumerateElementaryCycles(ids, adj, { maxCycles: 50 });
    expect(capped.cycles.length).toBe(50);
    expect(capped.truncated).toBe(true);
  });
});

describe('detectLoops — loops come from the equations, not only drawn links', () => {
  test('minimal SIR (no causalLinks at all) has 3 loops, including the contagion loop', () => {
    const sir = fixture('sir-minimal.json');
    const { reinforcing, balancing, truncated } = detectLoops(sir);
    expect(truncated).toBe(false);
    expect(reinforcing.length + balancing.length).toBe(3);
    expect(reinforcing).toHaveLength(1);
    const contagion = reinforcing[0];
    expect([...contagion.nodeIds].sort()).toEqual(['foi', 'infection', 'infectious']);
    expect(balancing.map(l => [...l.nodeIds].sort().join())).toEqual(
      expect.arrayContaining(['infection,susceptible', 'infectious,recovery']));
  });

  test('COVID model: all 37 elementary loops', () => {
    const covid = fixture('covid-seir-distancing.json');
    const { reinforcing, balancing, truncated } = detectLoops(covid);
    expect(truncated).toBe(false);
    expect(reinforcing.length + balancing.length).toBe(37);
    const chains = [...reinforcing, ...balancing].map(l => [...l.nodeIds].sort().join('>'));
    expect(new Set(chains).size).toBe(37);
    const has = ids => chains.includes([...ids].sort().join('>'));
    // the ones the old finder lost
    expect(has(['distancing_level', 'distancing_increase'])).toBe(true);
    expect(has(['deaths', 'living_population', 'prevalence', 'force_of_infection', 'infection', 'exposed', 'progression', 'infectious', 'death'])).toBe(true);
    expect([...reinforcing, ...balancing].filter(l => l.nodeIds.includes('target_distancing')).length).toBeGreaterThan(0);
  });

  test('an outflow whose rate does not read the stock adds no loop (flow -> source edge alone is no cycle)', () => {
    const m = {
      stocks: [{ id: 's', name: 's' }],
      flows: [{ id: 'f', name: 'f', sourceStockId: 's', destStockId: null, equation: '3' }],
      auxiliaries: [], constants: [], causalLinks: [],
    };
    const r = detectLoops(m);
    expect(r.reinforcing.length + r.balancing.length).toBe(0);
  });

  test('a loop count above the cap is reported as truncated', () => {
    const covid = fixture('covid-seir-distancing.json');
    const r = detectLoops(covid, { maxLoops: 10 });
    expect(r.truncated).toBe(true);
    expect(r.reinforcing.length + r.balancing.length).toBe(10);
  });
});

// ── Scoring ───────────────────────────────────────────────────────────────

describe('computeLoopDominance — SIR matches Loops That Matter', () => {
  const sir = fixture('sir-minimal.json');
  const dom = computeLoopDominance(sir, run(sir));
  const C = 'infectious>foi>infection';
  const D = 'susceptible>infection';
  const R = 'infectious>recovery';

  test('three loops, none dropped, nothing truncated', () => {
    expect(dom.loops.map(l => l.nodeNames.join('>')).sort()).toEqual([C, D, R].sort());
    expect(dom.totalLoops).toBe(3);
    expect(dom.loopsNotShown).toBe(0);
    expect(dom.enumerationTruncated).toBe(false);
  });

  test.each([
    // [day, contagion, depletion, recovery]  — textbook LTM, ±0.02
    [1, 0.80, 0.00, -0.20],
    [21.25, 0.77, 0.03, -0.20],
    [148.75, 0.07, 0.00, -0.93],
  ])('relative scores at day %s', (day, c, d, r) => {
    const iv = intervalAt(dom, day);
    expect(Math.abs(signed(dom, iv, C) - c)).toBeLessThan(0.02);
    expect(Math.abs(signed(dom, iv, D) - d)).toBeLessThan(0.02);
    expect(Math.abs(signed(dom, iv, R) - r)).toBeLessThan(0.02);
  });

  test('later in the run (day 85) the recovery loop still dominates at about -0.9', () => {
    const iv = intervalAt(dom, 85);
    expect(Math.abs(signed(dom, iv, R) + 0.90)).toBeLessThan(0.03);
    expect(Math.abs(signed(dom, iv, C) - 0.07)).toBeLessThan(0.03);
  });

  test('near the peak (day ~36) the scores swing: magnitudes only, loosely', () => {
    const iv = intervalAt(dom, 36);
    // At the turning point of the infectious stock the net flow is ~0; the
    // balancing susceptible-depletion loop briefly carries most of the change.
    const mags = Object.fromEntries([C, D, R].map(c => [c, Math.abs(signed(dom, iv, c))]));
    expect(mags[D]).toBeGreaterThan(0.5);
    expect(mags[C] + mags[D] + mags[R]).toBeCloseTo(1, 9);
  });

  test('relative scores sum (in absolute value) to 1 at every interval', () => {
    for (const iv of dom.intervals) {
      const sum = iv.shares.reduce((a, s) => a + Math.abs(s.signedShare), 0);
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
      expect(iv.hiddenShare).toBe(0);
    }
  });

  test('phases: contagion in charge first, recovery late; depletion never for the whole run', () => {
    const periods = dominancePeriods(dom.intervals);
    const names = periods.map(p => dom.loops.find(l => l.id === p.loopId).nodeNames.join('>'));
    expect(names[0]).toBe(C);
    expect(names.at(-1)).toBe(R);
    expect(periods.length).toBeGreaterThan(1);
    const { scored } = rankLoops(dom);
    const depletion = scored.find(e => e.loop.nodeNames.join('>') === D);
    expect(depletion.dominantFraction).toBeLessThan(0.1);
  });

  test('loop type (R/B) is structural: contagion R, depletion and recovery B', () => {
    expect(loopNamed(dom, C).type).toBe('R');
    expect(loopNamed(dom, D).type).toBe('B');
    expect(loopNamed(dom, R).type).toBe('B');
  });
});

describe('computeLoopDominance — COVID model (RK4)', () => {
  const covid = fixture('covid-seir-distancing.json');
  const dom = computeLoopDominance(covid, run(covid));
  const CONTAGION = 'exposed>progression>infectious>prevalence>force_of_infection>infection';
  const DISTANCING = 'exposed>progression>infectious>prevalence>target_distancing>distancing_increase>distancing_level>transmission_rate>force_of_infection>infection';

  test('all 37 loops are scored and shown; nothing is dropped', () => {
    expect(dom.loops.length).toBe(37);
    expect(dom.totalLoops).toBe(37);
    expect(dom.loopsNotShown).toBe(0);
    expect(dom.loops.every(l => l.blockedBy.length === 0)).toBe(true);
  });

  test('the contagion loop is in charge for the largest share of the run', () => {
    const { scored } = rankLoops(dom);
    expect(scored[0].loop.nodeNames.join('>')).toBe(CONTAGION);
    expect(scored[0].dominantFraction).toBeGreaterThan(0.4);
  });

  test('the prevalence -> target_distancing -> distancing_increase -> distancing_level loop is in charge for roughly a third', () => {
    const { scored } = rankLoops(dom);
    const e = scored.find(x => x.loop.nodeNames.join('>') === DISTANCING);
    expect(e).toBeDefined();
    expect(e.dominantFraction).toBeGreaterThan(0.25);
    expect(e.dominantFraction).toBeLessThan(0.42);
    expect(e.loop.type).toBe('B');
  });

  test('the distancing_level self-loop and the deaths -> living_population loops are scored', () => {
    expect(loopNamed(dom, 'distancing_level>distancing_increase')).toBeDefined();
    expect(dom.loops.some(l => l.nodeNames.includes('deaths') && l.nodeNames.includes('living_population'))).toBe(true);
  });

  test('scores are taken on the stored RK4 steps: one interval per saved step', () => {
    const res = run(covid);
    expect(dom.intervals.length).toBe(res.timeAxis.length - 1);
    expect(dom.intervals[0].time).toBe(res.timeAxis[0]);
    expect(dom.intervals[0].timeEnd).toBe(res.timeAxis[1]);
  });
});

describe('computeLoopDominance — loop cap is explicit', () => {
  test('past maxLoops the lowest-ranked loops are counted, not silently dropped', () => {
    const covid = fixture('covid-seir-distancing.json');
    const res = run(covid);
    const dom = computeLoopDominance(covid, res, { maxLoops: 10 });
    expect(dom.loops.length).toBe(10);
    expect(dom.totalLoops).toBe(37);
    expect(dom.loopsNotShown).toBe(27);
    // The relative scores still use all 37 loops: shown + hidden = 1
    for (const iv of dom.intervals) {
      const shown = iv.shares.reduce((a, s) => a + (s.share ?? 0), 0);
      expect(Math.abs(shown + iv.hiddenShare - 1)).toBeLessThan(1e-9);
    }
    // the loops that are ever in charge are kept
    const full = computeLoopDominance(covid, res);
    const ever = new Set(full.intervals.map(iv => iv.dominantLoopId));
    const keptIds = new Set(dom.loops.map(l => l.stableId));
    for (const id of ever) {
      const stable = full.loops.find(l => l.id === id).stableId;
      expect(keptIds.has(stable)).toBe(true);
    }
  });
});

describe('computeLoopDominance — sanity cases', () => {
  const cfg = { stopTime: 10, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: [] };

  test('single-stock exponential growth: one reinforcing loop, 100% throughout', () => {
    const m = {
      stocks: [{ id: 'p', name: 'p', initialEquation: '100' }],
      flows: [{ id: 'g', name: 'g', equation: 'p * 0.1', sourceStockId: null, destStockId: 'p' }],
      auxiliaries: [], constants: [], causalLinks: [], tableFunctions: [], subscriptRanges: [], experimentDefaults: {},
    };
    const dom = computeLoopDominance(m, buildModel(m, cfg).run());
    expect(dom.loops).toHaveLength(1);
    expect(dom.loops[0].type).toBe('R');
    for (const iv of dom.intervals) {
      expect(iv.shares[0].share).toBeCloseTo(1, 12);
      expect(iv.dominantLoopId).toBe(dom.loops[0].id);
    }
  });

  test('first-order goal seeking: one balancing loop, 100% throughout', () => {
    const m = {
      stocks: [{ id: 'x', name: 'x', initialEquation: '0' }],
      flows: [{ id: 'adj', name: 'adj', equation: '(goal - x) / 2', sourceStockId: null, destStockId: 'x' }],
      auxiliaries: [], constants: [{ id: 'goal', name: 'goal', value: 100 }],
      causalLinks: [], tableFunctions: [], subscriptRanges: [], experimentDefaults: {},
    };
    const dom = computeLoopDominance(m, buildModel(m, cfg).run());
    expect(dom.loops).toHaveLength(1);
    expect(dom.loops[0].type).toBe('B');
    for (const iv of dom.intervals) expect(iv.shares[0].share).toBeCloseTo(1, 12);
  });

  test('a model at equilibrium has no one in charge, rather than loop #1 by default', () => {
    const m = {
      stocks: [{ id: 'x', name: 'x', initialEquation: '100' }],
      flows: [{ id: 'adj', name: 'adj', equation: '(goal - x) / 2', sourceStockId: null, destStockId: 'x' }],
      auxiliaries: [], constants: [{ id: 'goal', name: 'goal', value: 100 }],
      causalLinks: [], tableFunctions: [], subscriptRanges: [], experimentDefaults: {},
    };
    const dom = computeLoopDominance(m, buildModel(m, cfg).run());
    for (const iv of dom.intervals) {
      expect(iv.dominantLoopId).toBeNull();
      expect(iv.shares[0].share).toBe(0);
    }
  });
});

describe('detectLoops — cached by structure', () => {
  const covid = fixture('covid-seir-distancing.json');

  test('moving a node or editing notes reuses the result; parameter bounds invalidate it', () => {
    const a = detectLoops(covid);
    const moved = { ...covid, graph: { nodes: { x: { x: 1, y: 2 } } }, description: 'changed', notes: 'n' };
    const slid = { ...covid, constants: covid.constants.map(c => (c.name === 'incubation_period' ? { ...c, value: c.value + 1 } : c)) };
    expect(detectLoops(moved)).toBe(a);
    expect(detectLoops(slid)).not.toBe(a);
  });

  test('changing an equation, a link or the loop cap does not', () => {
    const a = detectLoops(covid);
    const eq = { ...covid, flows: covid.flows.map((f, i) => (i === 0 ? { ...f, equation: f.equation + ' + 0' } : f)) };
    expect(detectLoops(eq)).not.toBe(a);
    expect(detectLoops({ ...covid, causalLinks: covid.causalLinks.slice(1) })).not.toBe(a);
    expect(detectLoops(covid, { maxLoops: 5 })).not.toBe(a);
  });

  test('a change of a constant\'s sign does (polarity inference reads it)', () => {
    const a = detectLoops(covid);
    const flipped = { ...covid, constants: covid.constants.map((c, i) => (i === 0 ? { ...c, value: -Math.abs(c.value || 1) } : c)) };
    expect(detectLoops(flipped)).not.toBe(a);
  });

  test('the shared result is frozen so one caller cannot change another\'s loops', () => {
    const r = detectLoops(covid);
    expect(Object.isFrozen(r)).toBe(true);
    expect(Object.isFrozen(r.reinforcing[0].linkIds)).toBe(true);
  });
});

describe('detectLoops — a node drag costs nothing', () => {
  test('a model with new graph/notes but the same arrays returns the earlier result without building a key', () => {
    const covid = fixture('covid-seir-distancing.json');
    const first = detectLoops(covid);
    const spy = vi.spyOn(JSON, 'stringify');
    for (let i = 0; i < 20; i++) {
      expect(detectLoops({ ...covid, graph: { nodes: { n: { x: i, y: i } } }, description: `d${i}` })).toBe(first);
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
