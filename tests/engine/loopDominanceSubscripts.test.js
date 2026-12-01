// Loop dominance on subscripted models (ADR-041): every element is scored as
// a scalar of its own. The check that matters: an arrayed model gives the
// same loops and the same scores as the same model written out by hand, one
// scalar variable per element.
import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { computeLoopDominance, structuralLoopLimit, loopAnalysisLimitWords } from '../../src/engine/loopDominance.js';
import { computeFullLoopDominance, runFullLoopAnalysis } from '../../src/engine/fullLoopAnalysis.js';
import { flattenSubscriptedModel, flattenSubscriptedResult, elementCycleKey } from '../../src/engine/subscriptFlatten.js';
import { detectLoops, MAX_LOOPS, MAX_LOOP_INSTANCES, MAX_ELEMENT_LOOPS } from '../../src/engine/loops.js';
import { loopRanking } from '../../src/engine/loopDominanceSummary.js';
import { indexRanking } from '../../src/ui/visual-designer/loopRankingContext.js';

const CONFIG = { startTime: 0, stopTime: 30, dt: 0.25, integrationMethod: 'euler', outputVariables: [], seed: 1, stochasticTerms: false };
const run = model => buildModel(model, CONFIG).run();

// Two customer segments sharing one market: word of mouth (R, per segment),
// churn (B, per segment), and market saturation through the SUM — which
// links the segments to each other.
function segments({ smooth = false } = {}) {
  const reader = smooth ? 'Perceived' : 'Customers';
  return {
    name: 'segments',
    subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['Dom', 'SME'] }],
    stocks: [{ id: 'cust', name: 'Customers', initialEquation: 'start', subscripts: ['seg'] }],
    flows: [
      { id: 'acq', name: 'Acquisition', equation: `wom * ${reader} * Remaining / market`, sourceStockId: null, destStockId: 'cust', subscripts: ['seg'] },
      { id: 'churn', name: 'Churn', equation: 'churn_frac * Customers', exceptEquations: { SME: 'Customers[SME] * 0.12' }, sourceStockId: 'cust', destStockId: null, subscripts: ['seg'] },
    ],
    auxiliaries: [
      { id: 'tot', name: 'Total', equation: 'SUM(Customers)' },
      { id: 'rem', name: 'Remaining', equation: 'market - Total' },
      ...(smooth ? [{ id: 'per', name: 'Perceived', equation: 'SMOOTH(Customers, 2)', subscripts: ['seg'] }] : []),
    ],
    constants: [
      { id: 'start', name: 'start', value: { Dom: 50, SME: 10 }, subscripts: ['seg'] },
      { id: 'cf', name: 'churn_frac', value: { Dom: 0.05, SME: 0.1 }, subscripts: ['seg'] },
      { id: 'wom', name: 'wom', value: 0.4 },
      { id: 'mkt', name: 'market', value: 1000 },
    ],
    causalLinks: [{ id: 'cl_tot_rem', fromId: 'tot', toId: 'rem', polarity: '-' }],
    tableFunctions: [], goals: [], experimentDefaults: CONFIG,
  };
}

// The same model, one scalar per element, written by hand.
function segmentsByHand({ smooth = false } = {}) {
  const q = n => `"${n}"`;
  const els = [['Dom', 50, 0.05], ['SME', 10, 0.1]];
  return {
    name: 'by hand',
    stocks: els.map(([e, s]) => ({ id: `cust::${e}`, name: `Customers[${e}]`, initialEquation: String(s) })),
    flows: els.flatMap(([e, , cf]) => [
      { id: `acq::${e}`, name: `Acquisition[${e}]`, equation: `wom * ${q(`${smooth ? 'Perceived' : 'Customers'}[${e}]`)} * Remaining / market`, sourceStockId: null, destStockId: `cust::${e}` },
      { id: `churn::${e}`, name: `Churn[${e}]`, equation: e === 'SME' ? `${q('Customers[SME]')} * 0.12` : `${cf} * ${q(`Customers[${e}]`)}`, sourceStockId: `cust::${e}`, destStockId: null },
    ]),
    auxiliaries: [
      { id: 'tot', name: 'Total', equation: `${q('Customers[Dom]')} + ${q('Customers[SME]')}` },
      { id: 'rem', name: 'Remaining', equation: 'market - Total' },
      ...(smooth ? els.map(([e]) => ({ id: `per::${e}`, name: `Perceived[${e}]`, equation: `SMOOTH(${q(`Customers[${e}]`)}, 2)` })) : []),
    ],
    constants: [{ id: 'wom', name: 'wom', value: 0.4 }, { id: 'mkt', name: 'market', value: 1000 }],
    causalLinks: [{ id: 'cl_tot_rem', fromId: 'tot', toId: 'rem', polarity: '-' }],
    tableFunctions: [], goals: [], subscriptRanges: [], experimentDefaults: CONFIG,
  };
}

const byNames = dom => new Map(dom.loops.map(l => [l.nodeNames.join(' > '), l]));

// A model with many genuine feedback loops (seven stocks, each inflow
// reading every stock) — 2,372 of them — with an optional segment range.
// Every loop reads its own element only, so each Design loop has exactly one
// copy per segment: the case where the old cap counted copies as mechanisms
// and refused a model that ranks when it is not segmented.
function loopFarm(nSeg) {
  const K = 7;
  const stocks = [], flows = [];
  for (let i = 0; i < K; i++) {
    stocks.push({ id: `s${i}`, name: `Stock_${i}`, initialEquation: '100', ...(nSeg ? { subscripts: ['seg'] } : {}) });
    const sum = Array.from({ length: K }, (_, j) => `Stock_${j}`).join(' + ');
    flows.push({
      id: `f${i}`, name: `Flow_${i}`, equation: `0.001 * (${sum}) - 0.01 * Stock_${i} + 0.05`,
      sourceStockId: null, destStockId: `s${i}`, ...(nSeg ? { subscripts: ['seg'] } : {}),
    });
  }
  return {
    name: `loop-farm-${nSeg}`,
    subscriptRanges: nSeg ? [{ id: 'seg', name: 'Segment', elements: Array.from({ length: nSeg }, (_, i) => `S${i}`) }] : [],
    stocks, flows, auxiliaries: [], constants: [],
    causalLinks: [], tableFunctions: [], goals: [],
    experimentDefaults: { ...CONFIG, stopTime: 4, dt: 1 },
  };
}

function groupedElementSearch(model) {
  const flat = flattenSubscriptedModel(model);
  return detectLoops(flat.model, {
    groupKeyOf: ids => elementCycleKey(ids, flat.origin),
    maxGroups: MAX_LOOPS,
    maxInstancesPerGroup: MAX_LOOP_INSTANCES,
    hardMaxCycles: MAX_ELEMENT_LOOPS,
  });
}

function expectSameScores(a, b) {
  const la = byNames(a), lb = byNames(b);
  expect([...la.keys()].sort()).toEqual([...lb.keys()].sort());
  expect(a.intervals.length).toBe(b.intervals.length);
  for (const [key, loopA] of la) {
    const loopB = lb.get(key);
    expect(loopA.type).toBe(loopB.type);
    for (let i = 0; i < a.intervals.length; i += 7) {
      const sa = a.intervals[i].shares.find(s => s.loopId === loopA.id).signedShare;
      const sb = b.intervals[i].shares.find(s => s.loopId === loopB.id).signedShare;
      if (sb == null) expect(sa).toBeNull(); else expect(sa).toBeCloseTo(sb, 9);
    }
  }
}

describe('the element model', () => {
  test('each element is a scalar, references resolve as the integrator resolves them', () => {
    const flat = flattenSubscriptedModel(segments());
    expect(flat.unsupported).toBeUndefined();
    const eq = id => [...flat.model.flows, ...flat.model.auxiliaries].find(v => v.id === id).equation;
    expect(eq('acq::Dom')).toBe('(((wom * "Customers[Dom]") * Remaining) / market)');
    expect(eq('churn::SME')).toBe('("Customers[SME]" * 0.12)');
    expect(eq('tot')).toBe('("Customers[Dom]" + "Customers[SME]")');
    expect(flat.model.constants.find(c => c.id === 'cf::SME').value).toBe(0.1);
    expect(flat.model.flows.find(f => f.id === 'churn::Dom').sourceStockId).toBe('cust::Dom');
    expect(flat.model.subscriptRanges).toBeUndefined();
  });

  test('MEAN, VMAX and VMIN are written out over the elements', () => {
    const m = segments();
    m.auxiliaries.push({ id: 'm1', name: 'avg', equation: 'MEAN(Customers)' }, { id: 'm2', name: 'top', equation: 'VMAX(Customers) - VMIN(Customers)' });
    const flat = flattenSubscriptedModel(m);
    const eq = id => flat.model.auxiliaries.find(v => v.id === id).equation;
    expect(eq('m1')).toBe('(("Customers[Dom]" + "Customers[SME]") / 2)');
    expect(eq('m2')).toBe('(MAX("Customers[Dom]", "Customers[SME]") - MIN("Customers[Dom]", "Customers[SME]"))');
  });

  test('the split run matches the run of the model written by hand', () => {
    const flat = flattenSubscriptedModel(segments());
    const r = flattenSubscriptedResult(run(segments()), flat);
    const h = run(segmentsByHand());
    for (const id of ['cust::Dom', 'cust::SME', 'churn::SME', 'tot']) {
      expect(r.timeSeries[id].at(-1)).toBeCloseTo(h.timeSeries[id].at(-1), 9);
    }
  });

  test('drawn links on subscripted variables keep their polarity per element', () => {
    const m = segments();
    m.causalLinks.push({ id: 'cl_c_churn', fromId: 'cust', toId: 'churn', polarity: '+' });
    const flat = flattenSubscriptedModel(m);
    const ids = flat.model.causalLinks.map(l => l.id).sort();
    expect(ids).toEqual(['cl_c_churn@cust::Dom>churn::Dom', 'cl_c_churn@cust::SME>churn::SME', 'cl_tot_rem']);
  });

  test('a table function reading a subscripted input is reported, not guessed', () => {
    const m = segments();
    m.tableFunctions = [{ id: 't1', name: 'curve', inputVariableId: 'cust', xyData: [[0, 0], [1, 1]] }];
    expect(flattenSubscriptedModel(m).unsupported).toBe('table');
    const dom = computeLoopDominance(m, run(segments()));
    expect(dom.unsupported).toBe('subscripted');
    expect(dom.unsupportedReason).toBe('table');
  });
});

describe('quick loop dominance on a subscripted model', () => {
  const dom = computeLoopDominance(segments(), run(segments()));

  test('is scored, with the same loops and scores as the model written by hand', () => {
    expect(dom.unsupported).toBeNull();
    expect(dom.subscripted).toBe(true);
    expectSameScores(dom, computeLoopDominance(segmentsByHand(), run(segmentsByHand())));
  });

  test('loops are per element, and say which Design loop they are an instance of', () => {
    const names = dom.loops.map(l => l.nodeNames.join(' → '));
    expect(names).toContain('Customers[SME] → Churn[SME]');
    expect(names).toContain('Customers[Dom] → Acquisition[Dom]');
    // Saturation: each segment's customers use up the one shared market.
    expect(names).toContain('Customers[SME] → Total → Remaining → Acquisition[SME]');
    const designLoops = detectLoops(segments());
    const design = new Set([...designLoops.reinforcing, ...designLoops.balancing].map(l => l.stableId));
    const churnDom = dom.loops.find(l => l.nodeNames.join(' → ') === 'Customers[Dom] → Churn[Dom]');
    expect(churnDom.baseNodeIds).toEqual(['cust', 'churn']);
    expect(churnDom.elements).toEqual(['Dom']);
    expect(design.has(churnDom.baseStableId)).toBe(true);
    for (const l of dom.loops) if (l.baseStableId) expect(design.has(l.baseStableId)).toBe(true);
  });

  test('the canvas ranking folds element loops into their Design loop', () => {
    const { byStableId } = indexRanking(loopRanking(dom));
    const churn = dom.loops.find(l => l.nodeNames.join(' → ') === 'Customers[Dom] → Churn[Dom]');
    const entry = byStableId.get(churn.baseStableId);
    expect(entry.instances).toBe(2);
    const ranked = loopRanking(dom).loops.filter(l => l.baseStableId === churn.baseStableId);
    expect(entry.dominantFraction).toBeCloseTo(ranked.reduce((a, l) => a + l.dominantFraction, 0), 12);
  });

  test('the structural check reads the element model, and says it counted per element', () => {
    expect(structuralLoopLimit(segments())).toBeNull();
    // MEAN(Customers) in every segment's churn links each segment's
    // customers to every other segment's churn: loops multiply.
    const els = Array.from({ length: 12 }, (_, i) => `e${i}`);
    const m = segments();
    m.subscriptRanges = [{ id: 'seg', name: 'Segment', elements: els }];
    m.constants = m.constants.map(c => (c.subscripts ? { ...c, value: Object.fromEntries(els.map(e => [e, 1])) } : c));
    m.flows = m.flows.map(f => (f.id === 'churn' ? { ...f, equation: 'churn_frac * Customers * MEAN(Customers) / market', exceptEquations: {} } : f));
    const limit = structuralLoopLimit(m);
    // One mechanism with an astronomical number of element paths: refused,
    // and said so as element copies rather than as distinct loops.
    expect(limit).toMatchObject({ reason: 'too-many-loops', perElement: true });
    expect(loopAnalysisLimitWords(limit)).toMatch(/^Counted element by element .* this model has more than/);
  });
});

describe('the loop cap counts Design loops, not element copies', () => {
  const SEGMENTS = 5;
  const baseLoops = detectLoops(loopFarm(0));
  const BASE = baseLoops.reinforcing.length + baseLoops.balancing.length;

  test('five segments of a model that ranks unsegmented still ranks', () => {
    const seg = loopFarm(SEGMENTS);
    expect(BASE).toBeGreaterThan(1000); // the old cap would have tripped on copies alone
    expect(BASE * SEGMENTS).toBeGreaterThan(MAX_LOOPS);
    const dom = computeLoopDominance(seg, buildModel(seg).run());
    expect(dom.unsupported).toBeNull();
    expect(dom.tooComplex).toBeUndefined();
    expect(dom.loops.length).toBeGreaterThan(0);
    // Every Design loop here has one copy per segment (same-element reads).
    expect(dom.totalLoops).toBe(BASE * SEGMENTS);
  });

  test('the search stops on distinct loops, and every copy is still scored', () => {
    const grouped = groupedElementSearch(loopFarm(SEGMENTS));
    expect(grouped.truncated).toBe(false);
    expect(grouped.groups).toBe(BASE);
    // The instances are all kept: a Design loop's share is the sum of its
    // copies, so dropping them would change the answer.
    expect(grouped.reinforcing.length + grouped.balancing.length).toBe(BASE * SEGMENTS);
  });

  test('the same search without grouping is refused — the bug this fixes', () => {
    const flat = flattenSubscriptedModel(loopFarm(SEGMENTS));
    expect(detectLoops(flat.model).truncated).toBe(true);
    expect(groupedElementSearch(loopFarm(SEGMENTS)).truncated).toBe(false);
  });
});

describe('full loop analysis on a subscripted model', () => {
  test('scores loops through a SMOOTH inside an arrayed equation, as the model by hand does', () => {
    const a = runFullLoopAnalysis(segments({ smooth: true }));
    const h = runFullLoopAnalysis(segmentsByHand({ smooth: true }));
    expect(a.dominance.unsupported).toBeNull();
    expect(a.dominance.full.delaysScored).toBe(2);
    expect(h.dominance.full.delaysScored).toBe(2);
    expectSameScores(a.dominance, h.dominance);
    expect(a.dominance.loops.some(l => l.via?.some(v => v.fn === 'SMOOTH'))).toBe(true);
  });

  test('ranks loops for one element, or for a whole subscripted variable', () => {
    const one = runFullLoopAnalysis(segments(), {}, { target: 'Customers[SME]' }).dominance;
    expect(one.full.target.name).toBe('Customers[SME]');
    const whole = runFullLoopAnalysis(segments(), {}, { target: 'cust' }).dominance;
    expect(whole.full.target).toMatchObject({ id: 'cust', name: 'Customers' });
    expect(whole.full.target.loopsReaching).toBeGreaterThanOrEqual(one.full.target.loopsReaching);
    expect(() => computeFullLoopDominance(segments(), run(segments()), { target: 'Nope' })).toThrow(/no stock, flow or auxiliary/);
  });
});
