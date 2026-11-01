import { describe, test, expect } from 'vitest';
import {
  nonFiniteSeries, clampWarnings, clampKinds, fastOscillation, oscillationArtifacts, dtConvergence,
} from '../../src/engine/behaviourChecks.js';

const model = {
  stocks: [{ id: 's', name: 'stock' }],
  flows: [],
  auxiliaries: [{ id: 'a', name: 'aux' }],
  constants: [],
};

const run = (timeSeries, axis = [0, 1, 2, 3, 4, 5], warnings = []) => ({ timeAxis: axis, timeSeries, warnings });

describe('nonFiniteSeries', () => {
  test('names the series and when the first bad value appeared', () => {
    const found = nonFiniteSeries(model, run({ s: [1, NaN, 3], a: [1, 2, 3] }));
    expect(found).toEqual([{ variableId: 's', name: 'stock', element: null, count: 1, firstIndex: 1 }]);
  });

  test('splits a subscripted series per element', () => {
    const found = nonFiniteSeries(model, run({
      s: [{ East: 1, West: 2 }, { East: Infinity, West: 3 }],
    }, [0, 1]));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ variableId: 's', element: 'East', count: 1, firstIndex: 1 });
  });

  test('a clean run has nothing to report', () => {
    expect(nonFiniteSeries(model, run({ s: [1, 2, 3] }))).toEqual([]);
  });
});

describe('clampWarnings', () => {
  test('keeps the engine\'s non-negative clamp notices and drops other warnings', () => {
    const kept = clampWarnings({ warnings: ['stock S was held at zero by the non-negative clamp', 'something else'] });
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatch(/clamp/);
  });
});

describe('fastOscillation', () => {
  test('a series reversing every step is flagged, in DT units', () => {
    const values = [1, 2, 1, 2, 1, 2, 1, 2];
    const axis = values.map((_, i) => i * 0.1);
    const found = fastOscillation(values, axis, 0.1);
    expect(found).not.toBeNull();
    expect(found.inDt).toBeLessThanOrEqual(8);
  });

  test('a slow real oscillation is not flagged', () => {
    const values = Array.from({ length: 200 }, (_, i) => Math.sin((2 * Math.PI * i) / 200));
    const axis = values.map((_, i) => i * 0.1);
    expect(fastOscillation(values, axis, 0.1)).toBeNull();
  });

  test('growth followed by a noisy plateau is not fast oscillation', () => {
    const values = [1e8, 2e8, 3e8, ...Array.from({ length: 100 }, (_, i) => 6e8 + (i % 2 ? 1e-7 : 0))];
    expect(fastOscillation(values, values.map((_, i) => i), 1)).toBeNull();
  });

  test('slow physical variation with local round-off is not fast oscillation', () => {
    const values = Array.from({ length: 160 }, (_, i) => {
      const phase = Math.floor(i / 20) % 4;
      return (phase === 0 ? 0.08 : phase === 1 ? 0.09 : phase === 2 ? 0.085 : 0.095)
        + (i % 2 ? 2e-17 : 0);
    });
    expect(fastOscillation(values, values.map((_, i) => i), 1)).toBeNull();
  });

  test('small genuine fast oscillations on a large baseline remain detectable', () => {
    const values = Array.from({ length: 40 }, (_, i) => 6e8 + (i % 2 ? 1e-3 : -1e-3));
    expect(fastOscillation(values, values.map((_, i) => i), 1)?.inDt).toBe(2);
  });

  test('cumulative reversals survive when each individual step is below tolerance', () => {
    const tolerance = 64 * Number.EPSILON;
    // Each delta is below tolerance, but a peak-to-trough excursion is twice it.
    const values = Array.from({ length: 100 }, (_, i) => {
      const phase = i % 8;
      return 0.5 + (phase <= 4 ? phase : 8 - phase) * tolerance / 2;
    });
    const found = fastOscillation(values, values.map((_, i) => i), 1);
    expect(found).not.toBeNull();
    expect(found.inDt).toBe(8);
  });

  test('a short period is measured in DT rather than saved samples', () => {
    const values = Array.from({ length: 40 }, (_, i) => i % 2);
    expect(fastOscillation(values, values.map((_, i) => i * 2), 0.5)?.inDt).toBe(8);
    expect(fastOscillation(values, values.map((_, i) => i * 3), 0.5)).toBeNull();
  });

  test('too few turns, or no DT, is not a finding', () => {
    expect(fastOscillation([1, 2, 1, 2], [0, 1, 2, 3], 1)).toBeNull();
    expect(fastOscillation([1, 2, 1, 2, 1, 2, 1], [0, 1, 2, 3, 4, 5, 6], 0)).toBeNull();
  });
});

describe('oscillationArtifacts', () => {
  test('returns the ringing element with its period', () => {
    const ringing = [1, 2, 1, 2, 1, 2, 1, 2];
    const found = oscillationArtifacts(model, run({ s: ringing }, ringing.map((_, i) => i * 0.25)), 0.25);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ variableId: 's', element: null });
  });

  test('large whole-run movement does not make a noisy plateau count as ringing', () => {
    const values = [1e8, 2e8, 3e8, ...Array.from({ length: 100 }, (_, i) => 6e8 + (i % 2 ? 1e-7 : 0))];
    expect(oscillationArtifacts(model, run({ s: values }, values.map((_, i) => i)), 1)).toEqual([]);
  });

  test('a series that is zero by design and only jitters with float noise is not ringing', () => {
    const noise = Array.from({ length: 40 }, (_, i) => (i % 2 ? 8e-10 : -3e-10));
    const axis = noise.map((_, i) => i * 0.25);
    expect(oscillationArtifacts(model, run({ s: noise }, axis), 0.25)).toEqual([]);
  });

  test('an element that is negligible beside its siblings is skipped; a real ringing sibling is not', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({
      Prepay: i % 2 ? 8e-10 : 0,
      Default: 1.2e7 + (i % 2 ? 5e4 : -5e4),
    }));
    const axis = rows.map((_, i) => i * 0.25);
    const found = oscillationArtifacts(model, run({ s: rows }, axis), 0.25);
    expect(found.map(f => f.element)).toEqual(['Default']);
  });

  test('a small but real ringing on a unit-scale variable is still reported', () => {
    const ringing = Array.from({ length: 40 }, (_, i) => 0.5 + (i % 2 ? 1e-3 : -1e-3));
    const axis = ringing.map((_, i) => i * 0.25);
    expect(oscillationArtifacts(model, run({ s: ringing }, axis), 0.25)).toHaveLength(1);
  });
});

describe('dtConvergence', () => {
  test('identical runs agree exactly', () => {
    const a = run({ s: [10, 9, 8] }, [0, 1, 2]);
    const result = dtConvergence(a, a);
    expect(result.compared).toBe(true);
    expect(result.over).toEqual([]);
    expect(result.worst.relative).toBe(0);
  });

  test('a series that moves with the step is reported, relative to its own scale', () => {
    const base = run({ s: [1000, 1000, 1000] }, [0, 1, 2]);
    const halved = run({ s: [1000, 1000, 1250] }, [0, 1, 2]);
    const result = dtConvergence(base, halved);
    expect(result.compared).toBe(true);
    expect(result.over).toHaveLength(1);
    expect(result.worst.relative).toBeCloseTo(0.2, 5);
  });

  test('axes that do not match decline rather than guess', () => {
    expect(dtConvergence(run({ s: [1, 2] }, [0, 1]), run({ s: [1, 2] }, [0, 0.5])))
      .toEqual({ compared: false, reason: 'axes-differ' });
  });

  test('a halved run that saves every step is compared at the base run\'s times', () => {
    // No SAVEPER: the half-step run records twice as many points.
    const base = run({ s: [0, 1, 2] }, [0, 1, 2]);
    const halved = run({ s: [0, 0.5, 1, 1.5, 2.4] }, [0, 0.5, 1, 1.5, 2]);
    const result = dtConvergence(base, halved);
    expect(result.compared).toBe(true);
    expect(result.worst.relative).toBeCloseTo(0.4 / 2.4, 5);
  });

  test('no second run means not compared', () => {
    expect(dtConvergence(run({ s: [1] }), null)).toEqual({ compared: false, reason: 'no-run' });
  });
});

describe('switch-driven ringing', () => {
  const switchModel = {
    stocks: [{ id: 'temp', equation: '' }],
    flows: [{ id: 'heat', equation: 'IF_THEN_ELSE(temp < 20, 3, 0)', destStockId: 'temp', sourceStockId: null }],
    auxiliaries: [],
    constants: [],
  };

  test('a stock fed by an IF_THEN_ELSE flow is flagged as switch-driven', () => {
    const ringing = Array.from({ length: 40 }, (_, i) => (i % 2 ? 19 : 21));
    const axis = ringing.map((_, i) => i * 0.25);
    const [found] = oscillationArtifacts(switchModel, run({ temp: ringing }, axis), 0.25);
    expect(found.switchDriven).toBe(true);
  });

  test('ringing with no switch behind it is not marked as switch-driven', () => {
    const ringing = [1, 2, 1, 2, 1, 2, 1, 2];
    const [found] = oscillationArtifacts(model, run({ s: ringing }, ringing.map((_, i) => i * 0.25)), 0.25);
    expect(found.switchDriven).toBe(false);
  });
});

describe('dtConvergence with ids', () => {
  test('only the listed series are compared, so a chattering flow no longer blocks the verdict', () => {
    const base = run({ stock: [1000, 1000, 1000], flow: [0, 5, 0] }, [0, 1, 2]);
    const halved = run({ stock: [1000, 1000, 1000], flow: [0, 0, 5] }, [0, 1, 2]);
    expect(dtConvergence(base, halved).over.map(d => d.variableId)).toEqual(['flow']);
    const stocksOnly = dtConvergence(base, halved, { ids: ['stock'] });
    expect(stocksOnly.compared).toBe(true);
    expect(stocksOnly.over).toEqual([]);
  });
});

describe('clampKinds', () => {
  test('sorts the engine\'s three clamp notices by what was held', () => {
    const kinds = clampKinds({ warnings: [
      "Flow 'Net Growth' computed a negative rate and was clamped at zero — it is one-way (uniflow). Mark it two-way (biflow) if reverse flow is intended.",
      "Stock 'Cash': outflows were limited to what the stock could supply (non-negative, conservation-safe).",
      "Stock 'Water[East]' clamped at zero (nonNegative)",
      'DELAY/SMOOTH functions advance by Euler steps even under RK4.',
    ] });
    expect(kinds).toEqual({ flow: ['Net Growth'], outflow: ['Cash'], stock: ['Water[East]'], other: [] });
  });
});
