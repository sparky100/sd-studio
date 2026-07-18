import { describe, test, expect } from 'vitest';
import { runBatch } from '../../src/engine/batchRun.js';
import { applyOverrides } from '../../src/engine/applyOverrides.js';

function expGrowthModel() {
  return {
    stocks: [{ id: 's1', name: 'S', units: 'units', initialEquation: '1', nonNegative: false }],
    flows: [{ id: 'f1', name: 'growth', units: 'units/time', equation: 'rate * S', sourceStockId: null, destStockId: 's1', biflow: false }],
    auxiliaries: [], constants: [{ id: 'c1', name: 'rate', units: '1/time', value: 0.1 }],
    tableFunctions: [], causalLinks: [], goals: [],
  };
}

function config() {
  return { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, outputVariables: ['s1'] };
}

describe('runBatch', () => {
  test('runs multiple variants and returns one result per run, in order', () => {
    const rates = [0.05, 0.1, 0.2];
    const runs = rates.map(r => ({
      label: `rate=${r}`,
      modelJson: applyOverrides(expGrowthModel(), { c1: r }).model,
      config: config(),
    }));
    const results = runBatch(runs);
    expect(results).toHaveLength(3);
    expect(results.map(r => r.label)).toEqual(['rate=0.05', 'rate=0.1', 'rate=0.2']);
    // Higher growth rate → higher final stock value — sanity-checks each run used its own override.
    const finals = results.map(r => r.result.timeSeries['s1'].at(-1));
    expect(finals[0]).toBeLessThan(finals[1]);
    expect(finals[1]).toBeLessThan(finals[2]);
  });

  test('no cross-run state leakage between successive runs', () => {
    const runs = [0, 1, 2].map(i => ({
      label: `run-${i}`,
      modelJson: applyOverrides(expGrowthModel(), { c1: 0.1 }).model,
      config: config(),
    }));
    const results = runBatch(runs);
    const series = results.map(r => r.result.timeSeries['s1']);
    expect(series[0]).toEqual(series[1]);
    expect(series[1]).toEqual(series[2]);
  });

  test('a model with validation errors produces an error entry, not a thrown exception', () => {
    const badModel = { ...expGrowthModel(), flows: [{ id: 'f1', name: 'growth', units: '', equation: 'undefined_var', sourceStockId: null, destStockId: 's1', biflow: false }] };
    const results = runBatch([{ label: 'bad', modelJson: badModel, config: config() }]);
    expect(results).toHaveLength(1);
    expect(results[0].error).toBeTruthy();
    expect(results[0].result).toBeUndefined();
  });

  test('calls onProgress once per run with done/total/label', () => {
    const runs = [0, 1].map(i => ({ label: `r${i}`, modelJson: expGrowthModel(), config: config() }));
    const calls = [];
    runBatch(runs, (done, total, label) => calls.push({ done, total, label }));
    expect(calls).toEqual([
      { done: 1, total: 2, label: 'r0' },
      { done: 2, total: 2, label: 'r1' },
    ]);
  });
});
