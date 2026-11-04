import { describe, test, expect } from 'vitest';
import {
  loopDisplayName, loopNamer, relatedNamedLoops, relatedLoopsText, loopTypeWords, rankLoops, splitByImportance, loopRanking, filterLoopEntries, MATTERS_THRESHOLD, stackedShareRows, chartLoopIds, groupByDesignLoop, OTHER_KEY, dominancePeriods, summarizeDominance, unscoredReason,
} from '../../src/engine/loopDominanceSummary.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';

const R1 = { id: 'R1', type: 'R', stableId: 'a|b', nodeNames: ['Population', 'Births'] };
const B1 = { id: 'B1', type: 'B', stableId: 'c|d', nodeNames: ['Population', 'Deaths'] };
const B2 = { id: 'B2', type: 'B', stableId: 'e', nodeNames: ['Orders', 'Backlog'], blockedBy: [{ id: 'o', name: 'Orders', reason: 'delay' }] };

function iv(time, r1, b1, b2 = null) {
  const shares = [{ loopId: 'R1', share: r1 }, { loopId: 'B1', share: b1 }, { loopId: 'B2', share: b2 }];
  const dom = shares.filter(s => s.share != null).sort((a, b) => b.share - a.share)[0];
  return { time, shares, dominantLoopId: dom ? dom.loopId : null };
}

describe('loopDisplayName', () => {
  test('uses the chain of variable names, closing the loop', () => {
    expect(loopDisplayName(R1)).toBe('Population → Births → Population');
  });
  test('a long chain is shortened', () => {
    expect(loopDisplayName({ ...R1, nodeNames: ['a', 'b', 'c', 'd', 'e', 'f'] })).toBe('a → b → c → … → a');
  });
  test('a name the modeller gave wins', () => {
    expect(loopDisplayName(R1, { 'a|b': 'Word of mouth' })).toBe('Word of mouth');
  });
});

describe('rankLoops', () => {
  test('orders by time in charge and separates loops that never score', () => {
    const dom = { loops: [R1, B1, B2], intervals: [iv(0, 0.8, 0.2), iv(1, 0.3, 0.7), iv(2, 0.2, 0.8)] };
    const { scored, unscored } = rankLoops(dom);
    expect(scored.map(e => e.loop.id)).toEqual(['B1', 'R1']);
    expect(scored[0].dominantFraction).toBeCloseTo(2 / 3);
    expect(unscored.map(e => e.loop.id)).toEqual(['B2']);
  });
});

describe('stackedShareRows', () => {
  test('loops outside the top set are summed into Other', () => {
    const dom = { loops: [R1, B1], intervals: [iv(0, 0.6, 0.4)] };
    expect(stackedShareRows(dom, ['R1'])).toEqual([{ time: 0, R1: 0.6, [OTHER_KEY]: 0.4 }]);
  });
  test('Other includes the share of loops not listed at all', () => {
    const dom = { loops: [R1, B1], intervals: [{ ...iv(0, 0.3, 0.2), hiddenShare: 0.5 }] };
    expect(stackedShareRows(dom, ['R1'])).toEqual([{ time: 0, R1: 0.3, [OTHER_KEY]: 0.7 }]);
  });
});

describe('chartLoopIds', () => {
  test('picks the loops that explain the most on average, not the ones in charge longest', () => {
    // R1 narrowly wins most steps; B1 is a close second throughout and
    // takes over strongly at the end, so it explains more on average.
    const intervals = [iv(0, 0.35, 0.3), iv(1, 0.35, 0.3), iv(2, 0.35, 0.3), iv(3, 0.05, 0.9), iv(4, 0.05, 0.9)];
    const ranking = rankLoops({ loops: [R1, B1], intervals });
    expect(ranking.scored[0].loop.id).toBe('R1');
    expect(chartLoopIds(ranking, 1)).toEqual(['B1']);
  });
});

describe('groupByDesignLoop', () => {
  const copy = (id, el, start = 0) => {
    const base = ['s_pop', 'f_births'];
    const rot = [...base.slice(start), ...base.slice(0, start)];
    return { id, type: 'R', stableId: `x${id}`, nodeIds: rot.map(b => `${b}::${el}`), nodeNames: rot.map(b => `${b.slice(2)}[${el}]`), baseNodeIds: rot, elements: [el], baseStableId: 'design-pop' };
  };
  const other = { id: 'B1', type: 'B', stableId: 'b', nodeIds: ['s_debt', 'f_cures'], nodeNames: ['debt', 'cures'], baseNodeIds: ['s_debt', 'f_cures'], elements: [], baseStableId: 'design-debt' };
  const ivs = (rows) => rows.map(([n, s, b], i) => {
    const shares = [{ loopId: 'R1', share: n, signedShare: n }, { loopId: 'R2', share: s, signedShare: s }, { loopId: 'B1', share: b, signedShare: -b }];
    const dom = [...shares].sort((x, y) => y.share - x.share)[0];
    return { time: i, shares, hiddenShare: 0, dominantLoopId: dom.loopId };
  });

  test('folds element copies into one loop, adding their shares and recomputing who is in charge', () => {
    // B1 narrowly beats each copy of the pop loop, but not the two together.
    const dom = { loops: [copy('R1', 'N'), copy('R2', 'S', 1), other], intervals: ivs([[0.3, 0.3, 0.4], [0.35, 0.3, 0.35]]) };
    const g = groupByDesignLoop(dom);
    expect(g.loops).toHaveLength(2);
    const pop = g.loops.find(l => l.members);
    expect(pop.nodeNames).toEqual(['pop', 'births']);
    expect(pop.members.map(m => m.elements[0])).toEqual(['N', 'S']);
    expect(pop.baseStableId).toBe('design-pop');
    expect(g.intervals.map(iv => iv.dominantLoopId)).toEqual([pop.id, pop.id]);
    expect(g.intervals[0].shares.find(s => s.loopId === pop.id).share).toBeCloseTo(0.6);
    expect(g.intervals[0].shares.find(s => s.loopId !== pop.id).signedShare).toBeCloseTo(-0.4);
    expect(new Set(g.loops.map(l => l.id)).size).toBe(2);
  });

  test('leaves a model with nothing to group as it is', () => {
    const dom = { loops: [copy('R1', 'N'), other], intervals: [] };
    expect(groupByDesignLoop(dom)).toBe(dom);
    const plain = { loops: [R1, B1], intervals: [iv(0, 0.6, 0.4)] };
    expect(groupByDesignLoop(plain)).toBe(plain);
  });
});

describe('dominancePeriods', () => {
  test('folds a one-step flicker into its neighbours', () => {
    const ids = ['R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'B1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1', 'R1'];
    const periods = dominancePeriods(ids.map(id => ({ dominantLoopId: id })));
    expect(periods).toEqual([{ loopId: 'R1', startIdx: 0, endIdx: ids.length }]);
  });
  test('keeps real phases', () => {
    const ids = [...Array(10).fill('R1'), ...Array(10).fill('B1')];
    expect(dominancePeriods(ids.map(id => ({ dominantLoopId: id }))).map(p => p.loopId)).toEqual(['R1', 'B1']);
  });
});

describe('summarizeDominance', () => {
  const nameOf = l => loopDisplayName(l);
  test('one loop the whole run', () => {
    const dom = { loops: [R1, B1], intervals: [iv(0, 0.9, 0.1), iv(1, 0.8, 0.2)] };
    const s = summarizeDominance(dom, nameOf);
    expect(s[0]).toMatch(/Population → Births → Population.*whole run/);
    expect(s[0]).toMatch(/reinforcing loop/);
  });
  test('a hand-over names when it happens', () => {
    const intervals = [];
    for (let i = 0; i < 20; i++) intervals.push(i < 10 ? iv(i * 5, 0.9, 0.1) : iv(i * 5, 0.1, 0.9));
    const s = summarizeDominance({ loops: [R1, B1], intervals }, nameOf);
    expect(s[0]).toMatch(/drives the behaviour first/);
    expect(s[1]).toMatch(/Around t=50, “Population → Deaths → Population” \(balancing\) takes over/);
    expect(s.join(' ')).toMatch(/growth slows or levels off/);
  });
  test('says how many handovers there are in all when brief ones are folded away', () => {
    // R1 then B1, each with a one-step flicker: two phases, five handovers.
    const b1At = i => (i >= 20 && i !== 30) || i === 5;
    const intervals = Array.from({ length: 40 }, (_, i) => (b1At(i) ? iv(i, 0.1, 0.9) : iv(i, 0.9, 0.1)));
    const s = summarizeDominance({ loops: [R1, B1], intervals }, nameOf);
    expect(s[1]).toMatch(/takes over/);
    expect(s.join(' ')).toMatch(/Counting brief handovers \(each under 5% of the run\), control changes hands 5 times in all — see the strip below\./);
  });
  test('nothing scorable says so', () => {
    const s = summarizeDominance({ loops: [B2], intervals: [{ time: 0, shares: [{ loopId: 'B2', share: null }], dominantLoopId: null }] }, nameOf);
    expect(s[0]).toMatch(/could be scored/);
  });
});

describe('unscoredReason / blockedBy', () => {
  test('names the variable and why', () => {
    expect(unscoredReason(B2)).toMatch(/Orders uses a delay or smoothing function/);
  });
  test('computeLoopDominance reports what blocks a loop', () => {
    const model = {
      stocks: [{ id: 's', name: 'Stock', initialEquation: '10' }],
      flows: [
        { id: 'f', name: 'Outflow', equation: 'SMOOTH(Stock, 3)', sourceStockId: 's', destStockId: null },
        // a second, scoreable loop, so the model isn't "mostly unscored"
        { id: 'g', name: 'Inflow', equation: 'Stock * 0.1', sourceStockId: null, destStockId: 's' },
      ],
      auxiliaries: [], constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl', fromId: 's', toId: 'f', polarity: '+' }],
    };
    const dom = computeLoopDominance(model, { timeSeries: { s: [10, 9], f: [1, 1], g: [1, 0.9] }, timeAxis: [0, 1] });
    const blocked = dom.loops.filter(l => l.nodeIds.includes('f'));
    expect(blocked.length).toBeGreaterThan(0);
    for (const loop of blocked) {
      expect(loop.nodeNames).toEqual(expect.arrayContaining(['Stock', 'Outflow']));
      expect(loop.blockedBy).toEqual([{ id: 'f', name: 'Outflow', reason: 'delay' }]);
    }
  });
});

describe('loops that matter', () => {
  // three loops over four intervals: A in charge throughout, B reaches 6%
  // once, C never above 2%.
  const dom = {
    loops: [
      { id: 'A', stableId: 'a', type: 'R', label: 'R1', nodeIds: ['x', 'y'], nodeNames: ['Stock X', 'Flow Y'] },
      { id: 'B', stableId: 'b', type: 'B', label: 'B1', nodeIds: ['x', 'z'], nodeNames: ['Stock X', 'Aux Z'] },
      { id: 'C', stableId: 'c', type: 'B', label: 'B2', nodeIds: ['w', 'v'], nodeNames: ['Stock W', 'Flow V'] },
    ],
    intervals: [0, 1, 2, 3].map(i => {
      const b = [0.03, 0.06, 0.01, 0.0][i];
      const c = [0.02, 0.02, 0.01, 0.01][i];
      return { time: i, shares: [{ loopId: 'A', share: 1 - b - c }, { loopId: 'B', share: b }, { loopId: 'C', share: c }], dominantLoopId: 'A' };
    }),
    totalLoops: 3,
  };

  test('a loop matters when ever in charge or ever at 5% or more; the rest are minor', () => {
    const { matters, minor } = splitByImportance(rankLoops(dom));
    expect(matters.map(e => e.loop.id)).toEqual(['A', 'B']);
    expect(minor.map(e => e.loop.id)).toEqual(['C']);
    expect(MATTERS_THRESHOLD).toBe(0.05);
  });

  test('loopRanking is plain data in the same order, with the same rule', () => {
    const r = loopRanking(dom);
    expect(r.loops.map(l => [l.id, l.matters])).toEqual([['A', true], ['B', true], ['C', false]]);
    expect(r.loops[1].peakShare).toBeCloseTo(0.06, 12);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  test('filterLoopEntries narrows by text, by a variable the loop passes through, and by type', () => {
    const { scored } = rankLoops(dom);
    expect(filterLoopEntries(scored, { query: 'aux z' }).map(e => e.loop.id)).toEqual(['B']);
    expect(filterLoopEntries(scored, { variableId: 'x' }).map(e => e.loop.id)).toEqual(['A', 'B']);
    expect(filterLoopEntries(scored, { type: 'B' }).map(e => e.loop.id)).toEqual(['B', 'C']);
    expect(filterLoopEntries(loopRanking(dom).loops, { type: 'R' }).map(l => l.id)).toEqual(['A']);
  });
});

describe('loopNamer', () => {
  const chain = nodeNames => ({ type: 'R', stableId: nodeNames.join('|'), nodeNames });
  const long = (id, ...mid) => ({ id, ...chain(['homes', 'time', 'deterrent', ...mid, 'orders', 'out']) });

  test('loops whose shortened names collide each get a distinguishing variable', () => {
    const a = long('R1', 'capacity', 'teams');
    const b = long('R2', 'queue');
    const name = loopNamer([a, b]);
    expect(loopDisplayName(a)).toBe(loopDisplayName(b));
    expect(name(a)).not.toBe(name(b));
    expect(name(a)).toContain('via capacity');
    expect(name(b)).toContain('via queue');
  });

  test('falls back to the length when no variable tells them apart', () => {
    const a = long('R1', 'x');
    const b = { ...long('R2', 'x'), nodeNames: [...long('R2', 'x').nodeNames, 'x'] };
    const name = loopNamer([a, b]);
    expect(name(a)).not.toBe(name(b));
  });

  test('names that are already unique, and custom names, are untouched', () => {
    const a = { id: 'R1', ...chain(['p', 'b']) };
    const b = { id: 'B1', type: 'B', stableId: 'z', nodeNames: ['p', 'd'] };
    const name = loopNamer([a, b], { z: 'Deaths' });
    expect(name(a)).toBe('p → b → p');
    expect(name(b)).toBe('Deaths');
  });
});

describe('relatedNamedLoops', () => {
  const names = { 'l1|l2|l3|l4|l5': 'Waits discourage orders', 'l5|l6': 'Other', 'l9|l1': 'One shared only' };

  test('lists named loops sharing at least two links, closest first', () => {
    const related = relatedNamedLoops({ stableId: 'l1|l2|l3|l5|l6|l7' }, names);
    expect(related.map(r => [r.name, r.shared, r.total])).toEqual([['Other', 2, 2], ['Waits discourage orders', 4, 5]].sort((x, y) => y[1] / y[2] - x[1] / x[2]));
    expect(related.some(r => r.name === 'One shared only')).toBe(false);
  });

  test('a named loop has none, and the text is short and readable', () => {
    expect(relatedNamedLoops({ stableId: 'l1|l2|l3|l4|l5' }, names)).toEqual([]);
    expect(relatedLoopsText([{ name: 'A', shared: 3, total: 5 }])).toBe('Built from your named loops: A (3 of 5 links)');
    expect(relatedLoopsText([])).toBe('');
  });
});

describe('loopTypeWords with a measured sign', () => {
  test('says when the run confirms or contradicts a provisional label', () => {
    expect(loopTypeWords({ type: 'R', polarityUncertain: false, polarityFromRun: true, runType: 'R' })).toBe('reinforcing (sign confirmed by the run)');
    expect(loopTypeWords({ type: 'R', polarityUncertain: true, runType: 'B' })).toBe('reinforcing by structure, but balancing in this run (polarity uncertain)');
    expect(loopTypeWords({ type: 'B', polarityUncertain: true })).toBe('balancing (polarity uncertain)');
  });
});

describe('loopRanking keeps the polarity the run left', () => {
  test('carries polarityUncertain and the measured sign into each ranked loop', () => {
    const loop = { ...R1, polarityUncertain: true, runType: 'B', polarityFromRun: false };
    const dom = { loops: [loop], intervals: [{ time: 0, shares: [{ loopId: 'R1', share: 1 }], dominantLoopId: 'R1' }] };
    expect(loopRanking(dom).loops[0]).toMatchObject({ polarityUncertain: true, runType: 'B', polarityFromRun: false });
    expect(loopRanking({ loops: [R1], intervals: dom.intervals }).loops[0].polarityUncertain).toBe(false);
  });
});
