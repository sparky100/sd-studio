import { describe, test, expect } from 'vitest';
import {
  nonFiniteSeries, clampWarnings, clampKinds, oscillationProfile, oscillationChange, oscillationArtifacts, dtConvergence,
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

describe('oscillationProfile', () => {
  const WAVE = Array.from({ length: 40 }, (_, i) => 10 + Math.sin((2 * Math.PI * i) / 8));

  test('measures the period in time units and the mean peak-to-trough swing', () => {
    const values = [1, 2, 1, 2, 1, 2, 1, 2];
    const profile = oscillationProfile(values, 0.25);
    expect(profile.turningPoints).toBeGreaterThanOrEqual(6);
    expect(profile.periodTime).toBeCloseTo(0.5, 10); // one sample up, one down
    expect(profile.amplitude).toBeCloseTo(1, 10);
  });

  test('saved-sample spacing, not DT, sets the time scale of the period', () => {
    const values = Array.from({ length: 40 }, (_, i) => (i % 2 ? 2 : 1));
    expect(oscillationProfile(values, 2).periodTime).toBeCloseTo(4, 10);
  });

  test('a genuine wave has many turns and a stable profile', () => {
    const profile = oscillationProfile(WAVE, 0.25);
    expect(profile.turningPoints).toBeGreaterThanOrEqual(6);
    expect(profile.periodTime).toBeCloseTo(2, 5); // 8 samples * 0.25
  });

  test('too few turns, no spacing, or noise is not an oscillation', () => {
    expect(oscillationProfile([1, 2, 1, 2], 1)).toBeNull();
    expect(oscillationProfile([1, 2, 1, 2, 1, 2, 1, 2], 0)).toBeNull();
    const noise = Array.from({ length: 100 }, (_, i) => 6e8 + (i % 2 ? 1e-7 : 0));
    expect(oscillationProfile(noise, 1)).toBeNull();
  });

  test('cumulative reversals survive when each individual step is below tolerance', () => {
    const tolerance = 64 * Number.EPSILON;
    const values = Array.from({ length: 100 }, (_, i) => {
      const phase = i % 8;
      return 0.5 + (phase <= 4 ? phase : 8 - phase) * tolerance / 2;
    });
    expect(oscillationProfile(values, 1).periodTime).toBeCloseTo(8, 10);
  });
});

describe('oscillationChange', () => {
  const profile = (periodTime, amplitude) => ({ turningPoints: 8, periodTime, amplitude });

  test('the same oscillation is stable, whatever its period', () => {
    expect(oscillationChange(profile(0.5, 1), profile(0.5, 1))).toBeNull();
    expect(oscillationChange(profile(40, 1), profile(40, 1))).toBeNull();
  });

  test('a changed period or swing is a material change', () => {
    expect(oscillationChange(profile(0.5, 1), profile(1, 1)).reason).toBe('period');
    expect(oscillationChange(profile(0.5, 1), profile(0.5, 0.5)).reason).toBe('amplitude');
  });

  test('an oscillation that is gone at half the step has disappeared', () => {
    expect(oscillationChange(profile(0.5, 1), null).reason).toBe('disappears');
  });
});

// A ringing series (alternates every sample) beside a halved run that is
// either constant, slower, or the same. The axis is in quarter units.
const RING_AXIS = Array.from({ length: 40 }, (_, i) => i * 0.25);
const alternating = Array.from({ length: 40 }, (_, i) => (i % 2 ? 2 : 1));
const doubled = Array.from({ length: 40 }, (_, i) => (Math.floor(i / 2) % 2 ? 2 : 1));
const constant = Array.from({ length: 40 }, () => 1.5);
const stableWave = Array.from({ length: 40 }, (_, i) => 10 + Math.sin((2 * Math.PI * i) / 8));

describe('oscillationArtifacts — discriminate by DT, not by period', () => {
  test('a data-driven wave that is the same at half the step is not ringing', () => {
    const found = oscillationArtifacts(model, run({ s: stableWave }, RING_AXIS), run({ s: stableWave }, RING_AXIS));
    expect(found).toEqual([]);
  });

  test('an oscillation that disappears at half the step is ringing', () => {
    const found = oscillationArtifacts(model, run({ s: alternating }, RING_AXIS), run({ s: constant }, RING_AXIS));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ variableId: 's', element: null, reason: 'disappears' });
  });

  test('an oscillation whose period changes at half the step is ringing', () => {
    const found = oscillationArtifacts(model, run({ s: alternating }, RING_AXIS), run({ s: doubled }, RING_AXIS));
    expect(found).toHaveLength(1);
    expect(found[0].reason).toBe('period');
    expect(found[0].base.periodTime).toBeCloseTo(0.5, 10);
    expect(found[0].halved.periodTime).toBeCloseTo(1, 10);
  });

  test('a swing that changes at the same period is ringing', () => {
    const wide = Array.from({ length: 40 }, (_, i) => (i % 2 ? 1.5 : -0.5));
    const narrow = Array.from({ length: 40 }, (_, i) => (i % 2 ? 1 : 0));
    const found = oscillationArtifacts(model, run({ s: wide }, RING_AXIS), run({ s: narrow }, RING_AXIS));
    expect(found).toHaveLength(1);
    expect(found[0].reason).toBe('amplitude');
  });

  test('nothing is claimed without a second run, or when the axes do not line up', () => {
    expect(oscillationArtifacts(model, run({ s: alternating }, RING_AXIS), null)).toEqual([]);
    expect(oscillationArtifacts(model, run({ s: alternating }, [0, 1, 2]), run({ s: alternating }, [0, 0.7, 1.4]))).toEqual([]);
  });

  test('a series that does not oscillate in this run is not a candidate', () => {
    const found = oscillationArtifacts(model, run({ s: constant }, RING_AXIS), run({ s: alternating }, RING_AXIS));
    expect(found).toEqual([]);
  });

  test('a series that is zero by design and only jitters with float noise is not ringing', () => {
    const noise = Array.from({ length: 40 }, (_, i) => (i % 2 ? 8e-10 : -3e-10));
    const found = oscillationArtifacts(model, run({ s: noise }, RING_AXIS), run({ s: constant }, RING_AXIS));
    expect(found).toEqual([]);
  });

  test('an element that is negligible beside its siblings is skipped; a changing sibling is not', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ Prepay: i % 2 ? 8e-10 : 0, Default: i % 2 ? 1.2e7 + 5e4 : 1.2e7 - 5e4 }));
    const halfRows = Array.from({ length: 40 }, (_, i) => ({ Prepay: 0, Default: Math.floor(i / 2) % 2 ? 1.2e7 + 5e4 : 1.2e7 - 5e4 }));
    const found = oscillationArtifacts(model, run({ s: rows }, RING_AXIS), run({ s: halfRows }, RING_AXIS));
    expect(found.map(f => f.element)).toEqual(['Default']);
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
    const slower = Array.from({ length: 40 }, (_, i) => (Math.floor(i / 2) % 2 ? 19 : 21));
    const axis = ringing.map((_, i) => i * 0.25);
    const [found] = oscillationArtifacts(switchModel, run({ temp: ringing }, axis), run({ temp: slower }, axis));
    expect(found.switchDriven).toBe(true);
  });

  test('ringing with no switch behind it is not marked as switch-driven', () => {
    const ringing = Array.from({ length: 40 }, (_, i) => (i % 2 ? 2 : 1));
    const constant = Array.from({ length: 40 }, () => 1.5);
    const axis = ringing.map((_, i) => i * 0.25);
    const [found] = oscillationArtifacts(model, run({ s: ringing }, axis), run({ s: constant }, axis));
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
