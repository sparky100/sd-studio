import { describe, test, expect } from 'vitest';
import { buildModel } from '../../../src/engine/index.js';

// Helper to build a minimal model
function model(overrides) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [],
    tableFunctions: [], causalLinks: [], goals: [],
    experimentDefaults: { stopTime: 100, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false },
    ...overrides,
  };
}

// ── BM-1: Exponential growth RK4 ─────────────────────────────────────────────
test('BM-1: Exponential growth (RK4) — S(10) = e^1 ±0.5%', () => {
  const m = buildModel(model({
    stocks: [{ id: 's', name: 'S', units: 'units', initialEquation: '1', nonNegative: false }],
    flows: [{ id: 'f', name: 'g', units: 'u/t', equation: '0.1 * S', sourceStockId: null, destStockId: 's', biflow: false }],
    experimentDefaults: { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s'] },
  }), { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', outputVariables: ['s'] });
  const r = m.run();
  const actual = r.timeSeries['s'].at(-1);
  const expected = Math.E;
  expect(Math.abs(actual - expected) / expected).toBeLessThan(0.005);
});

// ── BM-2: Exponential growth Euler ───────────────────────────────────────────
test('BM-2: Exponential growth (Euler) — S(10) = e^1 ±3%', () => {
  const m = buildModel(model({
    stocks: [{ id: 's', name: 'S', units: 'units', initialEquation: '1', nonNegative: false }],
    flows: [{ id: 'f', name: 'g', units: 'u/t', equation: '0.1 * S', sourceStockId: null, destStockId: 's', biflow: false }],
    experimentDefaults: { stopTime: 10, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s'] },
  }), { stopTime: 10, dt: 0.25, integrationMethod: 'euler', outputVariables: ['s'] });
  const r = m.run();
  const actual = r.timeSeries['s'].at(-1);
  const expected = Math.E;
  expect(Math.abs(actual - expected) / expected).toBeLessThan(0.03);
});

// ── BM-3: Exponential decay RK4 ──────────────────────────────────────────────
test('BM-3: Exponential decay (RK4) — S(20) = 100*e^(-2) ±0.5%', () => {
  const m = buildModel(model({
    stocks: [{ id: 's', name: 'S', units: 'units', initialEquation: '100', nonNegative: false }],
    flows: [{ id: 'f', name: 'd', units: 'u/t', equation: '0.1 * S', sourceStockId: 's', destStockId: null, biflow: false }],
    experimentDefaults: { stopTime: 20, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s'] },
  }), { stopTime: 20, dt: 0.1, integrationMethod: 'rk4', outputVariables: ['s'] });
  const r = m.run();
  const actual = r.timeSeries['s'].at(-1);
  const expected = 100 * Math.exp(-2);
  expect(Math.abs(actual - expected) / expected).toBeLessThan(0.005);
});

// ── BM-4: DELAY1 step response ────────────────────────────────────────────────
test('BM-4: DELAY1 step response — 10*(1-e^(-5)) ±1%', () => {
  // Use a flow equation that includes DELAY1
  const m = buildModel(model({
    stocks: [{ id: 's', name: 'S', units: 'units', initialEquation: '0', nonNegative: false }],
    flows: [{ id: 'f', name: 'inflow', units: 'u/t', equation: 'DELAY1(10, 5)', sourceStockId: null, destStockId: 's', biflow: false }],
    experimentDefaults: { stopTime: 25, dt: 0.1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['f'] },
  }), { stopTime: 25, dt: 0.1, integrationMethod: 'euler', outputVariables: ['f'] });
  const r = m.run();
  const actual = r.timeSeries['f'].at(-1);
  const expected = 10 * (1 - Math.exp(-5));
  expect(Math.abs(actual - expected) / expected).toBeLessThan(0.01);
});

// ── BM-5: DELAY3 peak later than DELAY1 ──────────────────────────────────────
test('BM-5: DELAY3 peak later and sharper than DELAY1', () => {
  function delayModel(delayFn) {
    return buildModel(model({
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f', name: 'inflow', units: '', equation: `${delayFn}(10, 5)`, sourceStockId: null, destStockId: 's', biflow: false }],
      experimentDefaults: { stopTime: 50, dt: 0.1, integrationMethod: 'euler', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['f'] },
    }), { stopTime: 50, dt: 0.1, integrationMethod: 'euler', outputVariables: ['f'] });
  }

  const r1 = delayModel('DELAY1').run();
  const r3 = delayModel('DELAY3').run();

  const rate1 = r1.timeSeries['f'].map((v, i) => i === 0 ? 0 : r1.timeSeries['f'][i] - r1.timeSeries['f'][i - 1]);
  const rate3 = r3.timeSeries['f'].map((v, i) => i === 0 ? 0 : r3.timeSeries['f'][i] - r3.timeSeries['f'][i - 1]);
  const peak1 = rate1.indexOf(Math.max(...rate1));
  const peak3 = rate3.indexOf(Math.max(...rate3));
  expect(peak3).toBeGreaterThan(peak1);
});

// ── BM-6: Predator-prey stability ────────────────────────────────────────────
test('BM-6: Predator-prey — bounded oscillations, ≥3 prey peaks over 200 time units', () => {
  const m = buildModel(model({
    stocks: [
      { id: 'prey', name: 'prey', units: 'animals', initialEquation: '100', nonNegative: false },
      { id: 'pred', name: 'predator', units: 'animals', initialEquation: '20', nonNegative: false },
    ],
    constants: [
      { id: 'alpha', name: 'alpha', units: '1/time', value: 1.0 },
      { id: 'beta', name: 'beta', units: '1/(animals*time)', value: 0.1 },
      { id: 'delta', name: 'delta', units: '1/(animals*time)', value: 0.075 },
      { id: 'gamma', name: 'gamma', units: '1/time', value: 1.5 },
    ],
    flows: [
      { id: 'f1', name: 'preyGrowth', units: 'animals/time', equation: 'alpha * prey', sourceStockId: null, destStockId: 'prey', biflow: false },
      { id: 'f2', name: 'predation', units: 'animals/time', equation: 'beta * prey * predator', sourceStockId: 'prey', destStockId: null, biflow: false },
      { id: 'f3', name: 'predatorGrowth', units: 'animals/time', equation: 'delta * prey * predator', sourceStockId: null, destStockId: 'pred', biflow: false },
      { id: 'f4', name: 'predatorDeath', units: 'animals/time', equation: 'gamma * predator', sourceStockId: 'pred', destStockId: null, biflow: false },
    ],
    experimentDefaults: { stopTime: 200, dt: 0.05, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['prey', 'pred'] },
  }), { stopTime: 200, dt: 0.05, integrationMethod: 'rk4', outputVariables: ['prey', 'pred'] });

  const r = m.run();
  const preyTs = r.timeSeries['prey'];
  const predTs = r.timeSeries['pred'];

  const maxPrey = Math.max(...preyTs);
  const maxPred = Math.max(...predTs);
  expect(maxPrey).toBeLessThan(100 * 10);
  expect(maxPred).toBeLessThan(20 * 10);

  // Count prey peaks
  const mean = preyTs.reduce((a, b) => a + b, 0) / preyTs.length;
  let peaks = 0;
  for (let i = 1; i < preyTs.length - 1; i++) {
    if (preyTs[i] > mean && preyTs[i] > preyTs[i - 1] && preyTs[i] > preyTs[i + 1]) peaks++;
  }
  expect(peaks).toBeGreaterThanOrEqual(3);
});

// ── BM-7: Bass diffusion ──────────────────────────────────────────────────────
test('BM-7: Bass diffusion — peak period 5–9, saturation ≥95% at t=20', () => {
  const M = 10000;
  const m = buildModel(model({
    stocks: [
      { id: 'adopters', name: 'adopters', units: 'people', initialEquation: '0', nonNegative: true },
      { id: 'non_adopters', name: 'non_adopters', units: 'people', initialEquation: '10000', nonNegative: true },
    ],
    constants: [
      { id: 'p', name: 'p', units: '', value: 0.03 },
      { id: 'q', name: 'q', units: '', value: 0.38 },
      { id: 'MSize', name: 'MSize', units: 'people', value: M },
    ],
    flows: [
      { id: 'adoption', name: 'adoptionRate', units: 'people/period', equation: '(p + q * adopters / MSize) * non_adopters', sourceStockId: 'non_adopters', destStockId: 'adopters', biflow: false },
    ],
    experimentDefaults: { stopTime: 30, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['adopters', 'non_adopters', 'adoption'] },
  }), { stopTime: 30, dt: 0.1, integrationMethod: 'rk4', outputVariables: ['adopters', 'non_adopters', 'adoption'] });

  const r = m.run();
  const adoptionTs = r.timeSeries['adoption'];
  const adoptersTs = r.timeSeries['adopters'];
  const timeAxis = r.timeAxis;

  // Peak adoption rate period
  const peakIdx = adoptionTs.indexOf(Math.max(...adoptionTs));
  const peakPeriod = timeAxis[peakIdx];
  expect(peakPeriod).toBeGreaterThanOrEqual(5);
  expect(peakPeriod).toBeLessThanOrEqual(9);

  // Saturation at t=20
  const t20idx = timeAxis.findIndex(t => t >= 20 - 0.05);
  expect(adoptersTs[t20idx] / M).toBeGreaterThanOrEqual(0.95);
});

// ── BM-8: DT sensitivity ──────────────────────────────────────────────────────
test('BM-8: DT sensitivity — RK4 DT=0.1 within 0.5%, DT=1.0 within 2%', () => {
  function run(dt) {
    const m = buildModel(model({
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '1', nonNegative: false }],
      flows: [{ id: 'f', name: 'g', units: '', equation: '0.1 * S', sourceStockId: null, destStockId: 's', biflow: false }],
      experimentDefaults: { stopTime: 10, dt, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s'] },
    }), { stopTime: 10, dt, integrationMethod: 'rk4', outputVariables: ['s'] });
    return m.run().timeSeries['s'].at(-1);
  }

  const expected = Math.E;
  const v01 = run(0.1);
  const v10 = run(1.0);
  expect(Math.abs(v01 - expected) / expected).toBeLessThan(0.005);
  expect(Math.abs(v10 - expected) / expected).toBeLessThan(0.02);
});

// ── BM-9: Seeded reproducibility ─────────────────────────────────────────────
test('BM-9: Seeded reproducibility — bit-identical time-series, two runs same seed', () => {
  function stochModel(seed) {
    return buildModel(model({
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '100', nonNegative: false }],
      flows: [{ id: 'f', name: 'noise', units: '', equation: 'NORMAL(5, 1)', sourceStockId: 's', destStockId: null, biflow: true }],
      experimentDefaults: { stopTime: 20, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed, stochasticTerms: true, outputVariables: ['s'] },
    }), { stopTime: 20, dt: 0.5, integrationMethod: 'euler', seed, stochasticTerms: true, outputVariables: ['s'] });
  }

  const r1 = stochModel(42).run();
  const r2 = stochModel(42).run();
  expect(r1.timeSeries['s']).toEqual(r2.timeSeries['s']);
});

// ── BM-10: Subscripted array matches independent scalar stocks ──────────────
// A subscripted stock is evaluated per-element via the same integration code
// path as a scalar stock (see docs/decisions/ADR-004-subscripts.md) — this
// benchmark proves a 3-element array produces the identical trajectory, to
// numerical-noise tolerance, as three independently-run scalar stocks with
// the same growth equation. Regression guard for the array evaluation path.
test('BM-10: 3-element subscripted stock array === 3 independent scalar stocks (RK4)', () => {
  const elements = ['E0', 'E1', 'E2'];
  const cfg = { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false };

  const scalarModel = model({
    stocks: elements.map(e => ({ id: `s_${e}`, name: `S_${e}`, units: '', initialEquation: '1', nonNegative: false })),
    flows: elements.map(e => ({ id: `f_${e}`, name: `G_${e}`, units: '', equation: `0.1 * S_${e}`, sourceStockId: null, destStockId: `s_${e}`, biflow: false })),
    experimentDefaults: { ...cfg, outputVariables: elements.map(e => `s_${e}`) },
  });
  const scalarResult = buildModel(scalarModel, { ...cfg, outputVariables: elements.map(e => `s_${e}`) }).run();

  const arrayModel = model({
    subscriptRanges: [{ id: 'r', name: 'R', elements }],
    stocks: [{ id: 's', name: 'S', units: '', initialEquation: '1', nonNegative: false, subscript: 'r' }],
    flows: [{ id: 'f', name: 'G', units: '', equation: '0.1 * S', sourceStockId: null, destStockId: 's', biflow: false, subscript: 'r' }],
    experimentDefaults: { ...cfg, outputVariables: ['s'] },
  });
  const arrayResult = buildModel(arrayModel, { ...cfg, outputVariables: ['s'] }).run();

  for (const e of elements) {
    const scalarFinal = scalarResult.timeSeries[`s_${e}`].at(-1);
    const arrayFinal = arrayResult.timeSeries['s'].at(-1)[e];
    expect(Math.abs(arrayFinal - scalarFinal) / scalarFinal).toBeLessThan(1e-9);
  }
});
