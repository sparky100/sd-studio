// Full loop analysis (ADR-040): the recording run, scoring through delays,
// and the strongest-path loop search.
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildModel } from '../../src/engine/index.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';
import { computeFullLoopDominance, runFullLoopAnalysis } from '../../src/engine/fullLoopAnalysis.js';

const fixture = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const run = (model, config = {}) => buildModel(model, { outputVariables: [], seed: 1, stochasticTerms: false, ...config }).run();
const byStable = dom => new Map(dom.loops.map(l => [l.stableId, l]));
const signedAt = (dom, loop, i) => dom.intervals[i].shares.find(s => s.loopId === loop.id)?.signedShare;
const scoreAt = (dom, loop, i) => dom.intervals[i].shares.find(s => s.loopId === loop.id)?.score;

const base = (stocks, flows, auxiliaries, constants, ed = {}) => ({
  name: 't', stocks, flows, auxiliaries, constants, causalLinks: [], tableFunctions: [],
  experimentDefaults: { startTime: 0, stopTime: 20, dt: 0.25, integrationMethod: 'euler', ...ed },
});
const stock = (id, name, init) => ({ id, name, initialEquation: String(init) });
const flow = (id, name, equation, sourceStockId, destStockId, biflow = false) => ({ id, name, equation, sourceStockId, destStockId, biflow });
const aux = (id, name, equation) => ({ id, name, equation });
const konst = (id, name, value) => ({ id, name, value });

// Goal-seeking stock whose correction reads a SMOOTH (or DELAY3) of the stock.
function smoothed(fn) {
  return base(
    [stock('s_x', 'x', 10)],
    [flow('f_adj', 'adjust', `(goal - perceived) / adj_time`, null, 's_x', true)],
    [aux('a_p', 'perceived', `${fn}(x, 3)`)],
    [konst('c_g', 'goal', 100), konst('c_t', 'adj_time', 2)],
  );
}
// The same model with the smoothing written out as stocks and flows.
function smoothedByHand(stages) {
  const stocks = [stock('s_x', 'x', 10)];
  const flows = [flow('f_adj', 'adjust', `(goal - perceived) / adj_time`, null, 's_x', true)];
  const tau = 3 / stages;
  for (let k = 1; k <= stages; k++) {
    const up = k === 1 ? 'x' : `l${k - 1}`;
    stocks.push(stock(`s_l${k}`, `l${k}`, 10));
    flows.push(flow(`f_l${k}`, `fl${k}`, `(${up} - l${k}) / ${tau}`, null, `s_l${k}`, true));
  }
  return base(stocks, flows, [aux('a_p', 'perceived', `l${stages}`)], [konst('c_g', 'goal', 100), konst('c_t', 'adj_time', 2)]);
}

describe('recording run (traceCalls)', () => {
  test('an ordinary run records nothing extra and is unchanged', () => {
    const m = smoothed('SMOOTH');
    const plain = run(m);
    const traced = run(m, { traceCalls: true });
    expect(plain.callTrace).toBeUndefined();
    expect(Object.keys(traced.callTrace)).toEqual(['a_p#0']);
    expect(traced.timeSeries).toEqual(plain.timeSeries);
  });

  test('records output, arguments and stage levels at each saved step', () => {
    const r = run(smoothed('DELAY3'), { traceCalls: true });
    const tr = r.callTrace['a_p#0'];
    expect(tr.fn).toBe('DELAY3');
    expect(tr.out).toHaveLength(r.timeAxis.length);
    expect(tr.out).toEqual(r.timeSeries.a_p);
    expect(tr.args[5][0]).toBeCloseTo(r.timeSeries.s_x[5], 12);
    expect(tr.levels[5]).toHaveLength(3);
    expect(tr.levels[5][2]).toBe(tr.out[5]);
  });

  test('a call in a branch not taken this step is NaN, not a stale value', () => {
    const m = base(
      [stock('s_x', 'x', 0)],
      [flow('f_in', 'inflow', 'IF_THEN_ELSE(TIME < 5, SMOOTH(x + 1, 2), 1)', null, 's_x')],
      [], [],
    );
    const r = run(m, { traceCalls: true });
    const tr = r.callTrace['f_in#0'];
    const late = r.timeAxis.findIndex(t => t >= 5);
    expect(Number.isFinite(tr.out[0])).toBe(true);
    expect(Number.isNaN(tr.out[late + 1])).toBe(true);
  });
});

describe('scoring through delays', () => {
  test.each([['SMOOTH', 1], ['DELAY3', 3]])('a loop through %s scores as its stock-and-flow expansion does', (fn, stages) => {
    const m = smoothed(fn), hand = smoothedByHand(stages);
    const full = computeFullLoopDominance(m, run(m, { traceCalls: true }));
    const quick = computeLoopDominance(hand, run(hand));
    const loop = full.loops.find(l => l.nodeIds.includes('s_x'));
    const handLoop = quick.loops.find(l => l.nodeIds.includes('s_x') && l.nodeIds.includes('a_p'));
    expect(loop.via).toEqual([{ fn, ownerId: 'a_p', ownerName: 'perceived' }]);
    expect(loop.type).toBe('B');
    let compared = 0;
    for (let i = 0; i < full.intervals.length; i++) {
      const a = scoreAt(full, loop, i), b = scoreAt(quick, handLoop, i);
      if (a == null || b == null) continue;
      expect(a).toBeCloseTo(b, 9);
      compared++;
    }
    expect(compared).toBeGreaterThan(40);
  });

  test('the quick analysis leaves the same loop unscored', () => {
    const m = smoothed('SMOOTH');
    const quick = computeLoopDominance(m, run(m));
    expect(quick.tooComplex?.reason).toBe('mostly-unscored');
  });

  test('a DELAY_FIXED link carries what its input did one delay earlier', () => {
    // Orders placed now arrive 2 time units later; the gap closes through the pipeline.
    const m = base(
      [stock('s_inv', 'inventory', 0)],
      [flow('f_arr', 'arrivals', 'DELAY_FIXED(orders, 2, 0)', null, 's_inv')],
      [aux('a_o', 'orders', 'MAX(0, (100 - inventory) / 4)')],
      [],
    );
    const r = run(m, { traceCalls: true });
    const full = computeFullLoopDominance(m, r);
    const loop = full.loops.find(l => l.nodeIds.includes('s_inv'));
    expect(loop.via[0].fn).toBe('DELAY_FIXED');
    expect(full.full.delaysScored).toBe(1);
    const lag = 2 / 0.25;
    // Before anything has come out of the pipeline, nothing moves through it.
    for (let i = 0; i < lag - 1; i++) expect(scoreAt(full, loop, i)).toBe(0);
    // Afterwards the loop is the only one and is scored every interval.
    const later = full.intervals.slice(lag + 1, lag + 20);
    expect(later.every(iv => iv.shares[0].score != null)).toBe(true);
    expect(later.some(iv => iv.dominantLoopId === loop.id)).toBe(true);
  });

  test('INITIAL cuts a loop: nothing flows through it', () => {
    const m = base(
      [stock('s_x', 'x', 1)],
      [flow('f_g', 'growth', 'x * 0.1 + INITIAL(x) * 0', null, 's_x')],
      [], [],
    );
    const full = computeFullLoopDominance(m, run(m, { traceCalls: true }));
    expect(full.full.initialCalls).toBe(1);
    expect(full.loops.every(l => !l.via.some(v => v.fn === 'INITIAL'))).toBe(true);
  });
});

describe('loop search', () => {
  test.each(['sir-minimal.json', 'covid-seir-distancing.json', 'small-predator-prey.json', 'mid-saas-support.json', 'table-fn-clinic.json'])(
    '%s: same loops and the same shares as the quick analysis', name => {
      const m = fixture(name);
      const r = run(m, { traceCalls: true });
      const quick = computeLoopDominance(m, r), full = computeFullLoopDominance(m, r);
      expect(full.method).toBe('full');
      const Q = byStable(quick), F = byStable(full);
      // Every loop that ever carries 0.1% of the behaviour is found (the
      // search is a heuristic: on the COVID model it misses one loop whose
      // share never exceeds 0.003%).
      for (const [id, l] of Q) {
        const matters = quick.intervals.some((iv, i) => Math.abs(signedAt(quick, l, i) ?? 0) >= 0.001);
        if (matters) expect(F.has(id)).toBe(true);
      }
      for (const [id, l] of F) {
        const q = Q.get(id);
        expect(q).toBeDefined();
        expect(l.type).toBe(q.type);
        for (let i = 0; i < quick.intervals.length; i += 7) {
          const a = signedAt(full, l, i), b = signedAt(quick, q, i);
          if (a != null && b != null) expect(a).toBeCloseTo(b, 4); // the missed loop is left out of the denominator
        }
      }
    });

  test('a model with too many loops to list is searched, not refused', () => {
    // Nine stocks, each one's inflow reading every other: the complete
    // digraph on 9 nodes has over 60,000 loops.
    const n = 9;
    const stocks = Array.from({ length: n }, (_, i) => stock(`s${i}`, `S${i}`, 1 + i));
    const flows = stocks.map((st, i) => flow(`f${i}`, `F${i}`, `${stocks.filter((_, j) => j !== i).map(o => `0.01 * ${o.name}`).join(' + ')} - 0.08 * ${st.name}`, null, st.id, true));
    const m = base(stocks, flows, [], [], { stopTime: 10, dt: 0.5 });
    const r = run(m, { traceCalls: true });
    expect(computeLoopDominance(m, r).tooComplex?.reason).toBe('too-many-loops');
    const full = computeFullLoopDominance(m, r);
    expect(full.tooComplex).toBeUndefined();
    expect(full.loops.length).toBeGreaterThan(0);
    expect(full.full.searchedIntervals).toBeGreaterThan(0);
    for (const iv of full.intervals) {
      const sum = iv.shares.reduce((a, s) => a + (s.share ?? 0), 0) + iv.hiddenShare;
      expect(sum === 0 || Math.abs(sum - 1) < 1e-9).toBe(true);
    }
  });

  test('a subscripted model is analysed on its elements (ADR-041)', () => {
    const m = base([{ ...stock('s_x', 'x', 1), subscripts: ['r'] }], [], [], []);
    m.subscriptRanges = [{ id: 'r', name: 'r', elements: ['a', 'b'] }];
    const dom = computeFullLoopDominance(m, { timeSeries: {}, timeAxis: [] });
    expect(dom.unsupported).toBeNull();
    expect(dom.method).toBe('full');
  });
});

describe('runFullLoopAnalysis', () => {
  test('period sampling is reported as unscored state, rather than reconstructed as a random or pure call', () => {
    const m = base([stock('s_x', 'x', 1)], [flow('f', 'f', 'sampled - x', null, 's_x', true)],
      [aux('a', 'sampled', 'SAMPLE_ON_CHANGE(INTEGER(TIME), x, 2)')], [], { stopTime: 2 });
    const out = runFullLoopAnalysis(m);
    expect(out.dominance.full.unscoredCalls).toContainEqual({ fn: 'SAMPLE_ON_CHANGE', ownerId: 'a', ownerName: 'sampled' });
    expect(out.dominance.full.unreadableEquations).toEqual([]);
  });

  test('re-runs at full resolution, whatever the model saves', () => {
    const m = smoothed('SMOOTH');
    m.experimentDefaults.savePer = 1;
    const out = runFullLoopAnalysis(m);
    expect(out.run.savePer).toBe(0.25);
    expect(out.dominance.full.fullResolution).toBe(true);
    expect(out.dominance.intervals).toHaveLength(80);
  });

  test('stops on a model with validation errors', () => {
    const m = base([stock('s_x', 'x', 1)], [flow('f', 'f', 'nope + 1', null, 's_x')], [], []);
    expect(() => runFullLoopAnalysis(m)).toThrow(/validation errors/);
  });
});

describe('loops for one output', () => {
  // Two separate systems: a goal-seeking stock a, and a stock b draining
  // through its own outflow. The output reads only a, or both.
  function twoSystems(outputEq) {
    return base(
      [stock('s_a', 'a', 0), stock('s_b', 'b', 50)],
      [flow('f_a', 'fill_a', '(goal - a) / 3', null, 's_a', true), flow('f_b', 'drain_b', 'b / 2', 's_b', null)],
      [aux('a_y', 'y', outputEq)],
      [konst('c_g', 'goal', 100)],
    );
  }

  test('only loops that reach the output are ranked for it', () => {
    const m = twoSystems('2 * a');
    const r = run(m, { traceCalls: true });
    const whole = computeFullLoopDominance(m, r);
    expect(whole.loops.map(l => l.nodeIds[0]).sort()).toEqual(['s_a', 's_b']);
    const forY = computeFullLoopDominance(m, r, { target: 'y' });
    expect(forY.full.target).toEqual({ id: 'a_y', name: 'y', loopsReaching: 1 });
    expect(forY.loops.map(l => l.nodeIds[0])).toEqual(['s_a']);
    expect(forY.intervals.slice(1).every(iv => iv.dominantLoopId === forY.loops[0].id)).toBe(true);
  });

  test('a loop’s score for an output is its loop score times how strongly it reaches it', () => {
    const m = twoSystems('a + b');
    const r = run(m, { traceCalls: true });
    const whole = computeFullLoopDominance(m, r);
    const forY = computeFullLoopDominance(m, r, { target: 'a_y' });
    expect(forY.loops).toHaveLength(2);
    // Both stocks feed y directly, so each loop reaches y with that one
    // link's score: the loop's score for y is its own score times it.
    // That score is |Δa| / |Δy|, which exceeds 1 here: b falls while a rises.
    const yA = (m2, i) => scoreAt(m2, m2.loops.find(l => l.nodeIds[0] === 's_a'), i);
    const { s_a: a, a_y: y } = r.timeSeries;
    let compared = 0;
    for (let i = 1; i < whole.intervals.length; i++) {
      const own = yA(whole, i), weighted = yA(forY, i);
      const dy = y[i + 1] - y[i];
      if (!own || !dy) continue;
      expect(weighted / own).toBeCloseTo(Math.abs((a[i + 1] - a[i]) / dy), 9);
      compared++;
    }
    expect(compared).toBeGreaterThan(10);
  });

  test('a loop through the output itself counts in full', () => {
    const m = twoSystems('a');
    m.flows[0].equation = '(goal - y) / 3';
    const r = run(m, { traceCalls: true });
    const whole = computeFullLoopDominance(m, r), forY = computeFullLoopDominance(m, r, { target: 'y' });
    const l = forY.loops[0];
    for (let i = 0; i < whole.intervals.length; i += 5) expect(scoreAt(forY, l, i)).toBeCloseTo(scoreAt(whole, whole.loops.find(w => w.stableId === l.stableId), i), 12);
  });

  test('an unknown output is a clear error', () => {
    const m = twoSystems('a');
    expect(() => computeFullLoopDominance(m, run(m, { traceCalls: true }), { target: 'nope' })).toThrow(/no stock, flow or auxiliary called "nope"/);
  });
});
