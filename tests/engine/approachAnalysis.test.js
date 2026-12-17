import { describe, test, expect } from 'vitest';
import { analyseApproach, buildDependencyGraph, feedbackComponents, turns } from '../../src/engine/approachAnalysis.js';
import { buildModel } from '../../src/engine/index.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const base = { flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], experimentDefaults: { stopTime: 20, dt: 0.25 } };
const ref = name => { const r = referenceModels.find(m => m.name === name); return r.model_json || r; };

// Savings with a fixed deposit: a running total, no feedback.
const runningTotal = {
  ...base,
  stocks: [{ id: 's', name: 'savings', initialEquation: '0' }],
  flows: [{ id: 'f', name: 'deposits', equation: 'deposit', destStockId: 's' }],
  constants: [{ id: 'c', name: 'deposit', value: 10 }],
};

// Compound interest: the stock feeds its own inflow, nothing else.
const compound = {
  ...base,
  stocks: [{ id: 's', name: 'balance', initialEquation: '100' }],
  flows: [{ id: 'f', name: 'interest', equation: 'balance * rate', destStockId: 's' }],
  constants: [{ id: 'c', name: 'rate', value: 0.05 }],
};

// Two stocks in a linear loop, buried in a long calculation from inputs
// that follows a set path over time.
function mostlyCalculation() {
  const auxiliaries = [{ id: 'a0', name: 'demand', equation: '100 + STEP(20, 5)' }];
  for (let i = 1; i <= 30; i++) auxiliaries.push({ id: `a${i}`, name: `calc${i}`, equation: `${i === 1 ? 'demand' : `calc${i - 1}`} * 1.01` });
  return {
    ...base,
    stocks: [{ id: 'x', name: 'stock_x', initialEquation: '10' }, { id: 'y', name: 'stock_y', initialEquation: '10' }],
    flows: [
      { id: 'fx', name: 'flow_x', equation: 'stock_y * 0.1 + calc30 * 0.001', destStockId: 'x' },
      { id: 'fy', name: 'flow_y', equation: 'stock_x * 0.05', sourceStockId: 'y' },
    ],
    auxiliaries,
  };
}

describe('analyseApproach — structure', () => {
  test('a running total is spreadsheet work', () => {
    const a = analyseApproach(runningTotal);
    expect(a.verdict).toBe('excel');
    expect(a.structure.groups).toEqual([]);
    expect(a.reasons[0].text).toMatch(/No variable feeds back/);
  });

  test('simple compounding is still spreadsheet work', () => {
    const a = analyseApproach(compound);
    expect(a.verdict).toBe('excel');
    expect(a.structure.groups.map(g => g.kind)).toEqual(['simple']);
    expect(a.reasons[0].text).toMatch(/simple compounding or draining \(balance\)/);
  });

  test('a small linear loop inside a big calculation is "either", and names the time-driven input', () => {
    const a = analyseApproach(mostlyCalculation());
    expect(a.verdict).toBe('either');
    expect(a.structure.timeDrivers).toEqual(['demand']);
    expect(a.reasons.some(r => r.favours === 'excel' && /Only 11% of the calculated variables/.test(r.text))).toBe(true);
    expect(a.suggestions.join(' ')).toMatch(/set path over time.*demand/);
    expect(a.suggestions.join(' ')).toMatch(/No loop has a delay/);
  });

  test.each(['Bass Diffusion', 'SIR Epidemic', 'Predator-Prey (Lotka-Volterra)', 'Inventory Oscillation (Stock Management)'])('%s is a Loop model', name => {
    const a = analyseApproach(ref(name));
    expect(a.verdict).toBe('loop');
    expect(a.structure.groups.some(g => g.kind === 'coupled')).toBe(true);
  });

  test('reads dependencies from equations, not drawn causal links', () => {
    const m = { ...compound, causalLinks: [] };
    expect(analyseApproach(m).structure.inFeedback).toBe(2);
  });

  test('a delay inside the feedback counts', () => {
    const a = analyseApproach(ref('Order Fulfillment Delays'));
    expect(a.reasons.some(r => /delays or smoothing/.test(r.text))).toBe(true);
  });

  test('a pipeline stock (material delay built from stocks) counts as a delay', () => {
    // backlog → capacity (training pipeline) → completions: two stages
    // passed on at stock / time, inside the capacity-planning loop.
    const m = {
      ...base,
      stocks: [
        { id: 'w', name: 'waiting', initialEquation: '100' },
        { id: 't', name: 'trainees', initialEquation: '0' },
        { id: 'a', name: 'teams', initialEquation: '10' },
        { id: 'd', name: 'done', initialEquation: '0' },
      ],
      flows: [
        { id: 'o', name: 'orders', equation: '50', destStockId: 'w' },
        { id: 'i', name: 'installs', equation: 'MIN(waiting / min_time, teams * 5)', sourceStockId: 'w', destStockId: 'd' },
        { id: 'r', name: 'recruits', equation: 'MAX(0, waiting / 5 - teams) / 1', destStockId: 't' },
        { id: 'q', name: 'qualifying', equation: 'trainees / training_time', sourceStockId: 't', destStockId: 'a' },
        { id: 'x', name: 'exits', equation: 'teams / working_life', sourceStockId: 'a' },
      ],
      constants: [
        { id: 'c1', name: 'min_time', value: 0.1 },
        { id: 'c2', name: 'training_time', value: 1.5 },
        { id: 'c3', name: 'working_life', value: 15 },
      ],
    };
    const a = analyseApproach(m);
    const g = a.structure.groups.find(x => x.kind === 'coupled');
    expect(g.delays.sort()).toEqual(['trainees', 'waiting']);
    // Draining to a cloud is decay, not a delay.
    expect(g.delays).not.toContain('teams');
    expect(a.suggestions.join(' ')).not.toMatch(/No loop has a delay/);
  });

  test('a single stock draining itself is still simple, not a delay', () => {
    const m = {
      ...base,
      stocks: [{ id: 's', name: 'level', initialEquation: '100' }],
      flows: [{ id: 'f', name: 'drain', equation: 'level / tau', sourceStockId: 's' }],
      constants: [{ id: 'c', name: 'tau', value: 4 }],
    };
    expect(analyseApproach(m).structure.groups.every(g => g.kind === 'simple' && g.delays.length === 0)).toBe(true);
  });

  test('an empty model is spreadsheet work and does not throw', () => {
    expect(analyseApproach({}).verdict).toBe('excel');
    expect(analyseApproach(null).verdict).toBe('excel');
  });
});

describe('analyseApproach — with a run', () => {
  test('adds behaviour: stocks on loops that turn', () => {
    const m = ref('Predator-Prey (Lotka-Volterra)');
    const a = analyseApproach(m, buildModel(m, {}).run());
    expect(a.fromRun).toBe(true);
    expect(a.behaviour.turningStocks).toEqual(expect.arrayContaining(['prey', 'predator']));
    expect(a.reasons.some(r => /change direction/.test(r.text))).toBe(true);
  });

  test('control passing between loops scores for Loop', () => {
    // Bass: the reinforcing word-of-mouth loop hands over to the balancing
    // saturation loop.
    const m = ref('Bass Diffusion');
    const a = analyseApproach(m, buildModel(m, {}).run());
    expect(a.behaviour.dominancePhases).toBeGreaterThanOrEqual(2);
    expect(a.reasons.some(r => /control passes between loops/.test(r.text))).toBe(true);
  });
});

describe('helpers', () => {
  test('feedbackComponents handles a long chain without overflowing the stack', () => {
    const n = 20000;
    const auxiliaries = Array.from({ length: n }, (_, i) => ({ id: `a${i}`, name: `v${i}`, equation: i ? `v${i - 1} + 1` : '1' }));
    const graph = buildDependencyGraph({ stocks: [], flows: [], auxiliaries });
    expect(feedbackComponents(graph)).toEqual([]);
  });

  test('turns counts changes of direction beyond 5% of the range', () => {
    expect(turns([0, 1, 2, 3])).toBe(0);
    expect(turns([0, 5, 0])).toBe(1);
    expect(turns([0, 5, 0, 5, 0])).toBe(3);
    expect(turns([0, 10, 9.8, 10])).toBe(0);
    expect(turns([1, 1, 1])).toBe(0);
  });
});
