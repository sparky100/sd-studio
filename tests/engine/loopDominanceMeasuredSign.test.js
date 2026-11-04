import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';

const CONFIG = { stopTime: 20, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: [] };

// An IF_THEN_ELSE puts a link of unknown sign in the loop, so the finder
// labels it provisionally (Rn?). The run measures the link's real direction.
const model = equation => ({
  stocks: [{ id: 's', name: 'Inventory', initialEquation: '10' }],
  flows: [{ id: 'f', name: 'orders', equation, destStockId: 's' }],
  auxiliaries: [], constants: [], causalLinks: [], tableFunctions: [], goals: [], subscriptRanges: [], experimentDefaults: {},
});
const dominance = equation => {
  const m = model(equation);
  return computeLoopDominance(m, buildModel(m, CONFIG).run()).loops[0];
};

describe('loop polarity measured in the run', () => {
  test('an uncertain label the run agrees with is confirmed', () => {
    const loop = dominance('IF_THEN_ELSE(Inventory > 0, Inventory * 0.1, 0)');
    expect(loop).toMatchObject({ type: 'R', label: 'R1', polarityUncertain: false, runType: 'R', polarityFromRun: true });
  });

  test('one the run contradicts stays uncertain and reports what was measured', () => {
    // The link is provisionally '+', but orders fall as Inventory rises.
    const loop = dominance('IF_THEN_ELSE(Inventory > 0, 5 - Inventory * 0.1, 0)');
    expect(loop).toMatchObject({ type: 'R', label: 'R1?', polarityUncertain: true, runType: 'B' });
    expect(loop.polarityFromRun).toBe(false);
  });

  test('a loop whose labels are certain is left alone', () => {
    const loop = dominance('Inventory * 0.1');
    expect(loop.polarityUncertain).toBe(false);
    expect(loop.runType).toBeUndefined();
  });
});
