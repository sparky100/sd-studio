import { describe, test, expect } from 'vitest';
import {
  loopDisplayName, rankLoops, stackedShareRows, OTHER_KEY, dominancePeriods, summarizeDominance, unscoredReason,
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
      flows: [{ id: 'f', name: 'Outflow', equation: 'SMOOTH(Stock, 3)', sourceStockId: 's', destStockId: null }],
      auxiliaries: [], constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl', fromId: 's', toId: 'f', polarity: '+' }],
    };
    const dom = computeLoopDominance(model, { timeSeries: { s: [10, 9], f: [1, 1] }, timeAxis: [0, 1] });
    expect(dom.loops.length).toBeGreaterThan(0);
    for (const loop of dom.loops) {
      expect(loop.nodeNames).toEqual(expect.arrayContaining(['Stock', 'Outflow']));
      expect(loop.blockedBy).toEqual([{ id: 'f', name: 'Outflow', reason: 'delay' }]);
    }
  });
});
