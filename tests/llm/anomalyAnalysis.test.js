import { describe, test, expect } from 'vitest';
import { findAnomalies, explainAnomaly } from '../../src/llm/anomalyAnalysis.js';
import { buildAnomalyPrompt } from '../../src/llm/prompts.js';

const model = {
  name: 'Reservoir',
  stocks: [{ id: 's_tank', name: 'Tank', units: 'litres', initialEquation: '10', nonNegative: false }],
  flows: [
    { id: 'f_in', name: 'inflow', units: 'litres/week', equation: 'supply', sourceStockId: null, destStockId: 's_tank' },
    { id: 'f_out', name: 'outflow', units: 'litres/week', equation: 'demand', sourceStockId: 's_tank', destStockId: null },
  ],
  auxiliaries: [
    { id: 'a_supply', name: 'supply', units: 'litres/week', equation: '5' },
    { id: 'a_demand', name: 'demand', units: 'litres/week', equation: '8' },
  ],
  constants: [],
  causalLinks: [],
  goals: [
    { id: 'g1', label: 'Tank stays above 5', metric: 'always', operator: '>', target: 5, variableId: 's_tank' },
    { id: 'g2', label: 'Tank ends small', metric: 'stock final value', operator: '<', target: 5, variableId: 's_tank' },
  ],
  experimentDefaults: { timeUnit: 'weeks' },
};

const result = {
  timeAxis: [0, 1, 2, 3],
  timeSeries: {
    s_tank: [10, 6, -2, -5],
    f_in: [5, 5, 5, 5],
    f_out: [4, 9, 11, 10],
  },
  warnings: [],
};

describe('findAnomalies — negative stocks', () => {
  test('reports the first crossing, the lowest value and when', () => {
    const neg = findAnomalies(model, result).find(a => a.kind === 'negative-stock');
    expect(neg).toMatchObject({
      variableId: 's_tank', variableName: 'Tank', element: null,
      firstAt: 2, min: -5, minAt: 3, endValue: -5, nonNegative: false,
    });
    expect(neg.title).toBe('Tank went negative');
    expect(neg.detail).toContain('week 2');
    expect(neg.detail).toContain('week 3');
  });

  test('a run where nothing goes negative reports no negative stocks', () => {
    const clean = { ...result, timeSeries: { ...result.timeSeries, s_tank: [10, 8, 7, 6] } };
    expect(findAnomalies({ ...model, goals: [] }, clean).filter(a => a.kind === 'negative-stock')).toEqual([]);
  });

  test('a subscripted stock is reported per element, naming the element', () => {
    const sub = { stocks: [{ id: 's_tank', name: 'Tank', units: 'litres', subscripts: ['region'], initialEquation: '10' }], flows: [], auxiliaries: [], constants: [], causalLinks: [], goals: [], experimentDefaults: { timeUnit: 'weeks' } };
    const r = { timeAxis: [0, 1, 2], timeSeries: { s_tank: [{ East: 5, West: 5 }, { East: -1, West: 5 }, { East: -3, West: 5 }] }, warnings: [] };
    const negs = findAnomalies(sub, r);
    expect(negs).toHaveLength(1);
    expect(negs[0]).toMatchObject({ element: 'East', min: -3, title: 'Tank[East] went negative' });
  });
});

describe('findAnomalies — missed goals', () => {
  test('an assertion that breaks is reported with when it broke', () => {
    const g = findAnomalies(model, result).find(a => a.kind === 'goal');
    expect(g).toMatchObject({ goalId: 'g1', violatedAt: 2, title: 'Goal missed: Tank stays above 5' });
    expect(g.detail).toContain('week 2');
  });

  test('a satisfied goal is not reported', () => {
    expect(findAnomalies(model, result).find(a => a.goalId === 'g2')).toBeUndefined();
  });

  test('a final-value goal that misses describes actual vs target', () => {
    const m = { ...model, goals: [{ id: 'g3', label: 'Tank ends big', metric: 'stock final value', operator: '>', target: 100, variableId: 's_tank' }] };
    const g = findAnomalies(m, result).find(a => a.goalId === 'g3');
    expect(g.detail).toContain('target is > 100');
  });
});

describe('explainAnomaly — the deterministic context sent to the AI', () => {
  test('a negative stock brings its flows around the event', () => {
    const a = findAnomalies(model, result).find(x => x.kind === 'negative-stock');
    const ctx = explainAnomaly(model, result, a);
    expect(ctx.kind).toBe('negative-stock');
    expect(ctx.stock).toMatchObject({ name: 'Tank', units: 'litres', nonNegative: false });
    expect(ctx.firstBelowZero).toBe('week 2');
    const out = ctx.outflows.find(f => f.name === 'outflow');
    expect(out).toMatchObject({ value: 11, justBefore: { value: 9 } });
    expect(ctx.inflows.map(f => f.name)).toEqual(['inflow']);
    expect(ctx.loops).toEqual([]);
  });

  test('the loops a variable sits on are named with their members', () => {
    const looped = {
      ...model,
      causalLinks: [
        { id: 'cl1', fromId: 's_tank', toId: 'a_supply', polarity: '-' },
        { id: 'cl2', fromId: 'a_supply', toId: 'f_in', polarity: '+' },
      ],
    };
    const a = findAnomalies(looped, result).find(x => x.kind === 'negative-stock');
    const ctx = explainAnomaly(looped, result, a);
    expect(ctx.loops.length).toBeGreaterThan(0);
    expect(ctx.loops[0].members).toContain('Tank');
    expect(['reinforcing', 'balancing']).toContain(ctx.loops[0].type);
  });

  test('a missed goal brings the goal and the variable behaviour', () => {
    const a = findAnomalies(model, result).find(x => x.kind === 'goal');
    const ctx = explainAnomaly(model, result, a);
    expect(ctx.kind).toBe('goal');
    expect(ctx.goal).toMatchObject({ operator: '>', target: 5, metric: 'always' });
    expect(ctx.brokeAt).toBe('week 2');
    expect(ctx.aroundBreak.value).toBe(-2);
    expect(ctx.behaviourOverRun).toContain('Tank');
  });
});

describe('buildAnomalyPrompt', () => {
  test('names the problem and embeds the context and equations', () => {
    const a = findAnomalies(model, result).find(x => x.kind === 'negative-stock');
    const prompt = buildAnomalyPrompt(model, result, a, explainAnomaly(model, result, a));
    expect(prompt).toContain('Tank went negative');
    expect(prompt).toContain('"firstBelowZero": "week 2"');
    expect(prompt).toContain('Deterministic analysis');
    expect(prompt).toContain('What to check or try');
  });
});
