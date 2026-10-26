import { describe, test, expect } from 'vitest';
import {
  nonFiniteSeries, clampWarnings, fastOscillation, oscillationArtifacts, dtConvergence,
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

  test('no second run means not compared', () => {
    expect(dtConvergence(run({ s: [1] }), null)).toEqual({ compared: false, reason: 'no-run' });
  });
});
