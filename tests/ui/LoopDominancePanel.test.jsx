import { describe, test, expect, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import LoopDominancePanel, { buildDominanceSegments } from '../../src/ui/execute/LoopDominancePanel.jsx';

beforeAll(() => {
  // Recharts' ResponsiveContainer uses ResizeObserver; jsdom doesn't have it.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(cleanup);

function model() {
  return {
    stocks: [{ id: 'pop', name: 'pop', units: '', initialEquation: '100' }],
    flows: [
      { id: 'births', name: 'births', units: '', equation: 'pop * 0.1', sourceStockId: null, destStockId: 'pop', biflow: false },
      { id: 'deaths', name: 'deaths', units: '', equation: 'pop * (0.007 + 0.01 * TIME)', sourceStockId: 'pop', destStockId: null, biflow: false },
    ],
    auxiliaries: [], constants: [],
    causalLinks: [{ id: 'cl1', fromId: 'pop', toId: 'births', polarity: '+' }],
    tableFunctions: [], goals: [], subscriptRanges: [], experimentDefaults: {},
  };
}

describe('buildDominanceSegments', () => {
  test('collapses a run of identical dominant ids into one segment', () => {
    const intervals = [{ dominantLoopId: 'R1' }, { dominantLoopId: 'R1' }, { dominantLoopId: 'B1' }, { dominantLoopId: 'B1' }, { dominantLoopId: 'B1' }];
    const segs = buildDominanceSegments(intervals);
    expect(segs).toEqual([
      { loopId: 'R1', startIdx: 0, endIdx: 2 },
      { loopId: 'B1', startIdx: 2, endIdx: 5 },
    ]);
  });

  test('a null dominant id gets its own segment, not merged into a neighbour', () => {
    const intervals = [{ dominantLoopId: 'R1' }, { dominantLoopId: null }, { dominantLoopId: 'R1' }];
    const segs = buildDominanceSegments(intervals);
    expect(segs).toEqual([
      { loopId: 'R1', startIdx: 0, endIdx: 1 },
      { loopId: null, startIdx: 1, endIdx: 2 },
      { loopId: 'R1', startIdx: 2, endIdx: 3 },
    ]);
  });

  test('an empty interval list returns no segments', () => {
    expect(buildDominanceSegments([])).toEqual([]);
  });
});

describe('LoopDominancePanel', () => {
  test('with no result yet, prompts to run the model first', () => {
    render(<LoopDominancePanel model={model()} result={null} />);
    expect(screen.getByText(/Run the model first/)).toBeTruthy();
  });

  test('a model with no detected loops says so, not an empty chart', () => {
    const noLoopModel = {
      stocks: [{ id: 's1', name: 's1', initialEquation: '10' }],
      flows: [{ id: 'f1', name: 'f1', equation: '1', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [], constants: [], causalLinks: [], tableFunctions: [], subscriptRanges: [], experimentDefaults: {},
    };
    render(<LoopDominancePanel model={noLoopModel} result={{ timeSeries: { s1: [10, 11], f1: [1, 1] }, timeAxis: [0, 1] }} />);
    expect(screen.getByText(/No feedback loops detected/)).toBeTruthy();
  });

  test('a subscripted model reports the unsupported gate, not a crash', () => {
    const m = model();
    m.stocks = m.stocks.map(s => ({ ...s, subscripts: ['region'] }));
    render(<LoopDominancePanel model={m} result={{ timeSeries: {}, timeAxis: [0, 1] }} />);
    const help = screen.getByTestId('dominance-subscripted-help');
    expect(help.textContent).toMatch(/doesn’t work yet for models with subscripts/);
    // Says what to do instead, not just "not supported".
    expect(help.textContent).toMatch(/What you can do for now/);
    expect(help.querySelectorAll('li').length).toBe(5);
  });

  test('a model with real loops and a result renders the dominance UI without throwing', () => {
    const timeSeries = { pop: [100, 105, 110], births: [10, 10.5, 11], deaths: [3, 3.5, 4] };
    render(<LoopDominancePanel model={model()} result={{ timeSeries, timeAxis: [0, 1, 2] }} />);
    expect(screen.getByText('Current share (last interval)')).toBeTruthy();
    expect(screen.getByText(/R1/)).toBeTruthy();
    expect(screen.getByText(/B1/)).toBeTruthy();
  });
});
