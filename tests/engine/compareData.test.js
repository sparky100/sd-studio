import { describe, test, expect } from 'vitest';
import { compareEmpiricalData } from '../../src/engine/compareData.js';

describe('compareEmpiricalData', () => {
  function result(timeAxis, values) {
    return { timeAxis, timeSeries: { pop: values } };
  }

  function modelWithEvidence(points) {
    return {
      stocks: [{ id: 'pop', name: 'Population', units: 'people' }],
      evidence: [{ id: 'ev1', type: 'data', description: 'Census', dataPoints: points }],
      backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'stock', targetId: 'pop' }],
      experimentDefaults: { stopTime: 10, outputVariables: ['pop'] },
    };
  }

  test('returns empty when no empirical data', () => {
    const r = compareEmpiricalData({ stocks: [], experimentDefaults: { outputVariables: [] } }, result([0, 1], [0, 1]));
    expect(r.comparisons).toEqual([]);
    expect(r.summary).toBeNull();
  });

  test('interpolates simulation and computes metrics', () => {
    const m = modelWithEvidence([{ time: 0, value: 0 }, { time: 5, value: 5 }, { time: 10, value: 10 }]);
    const r = result([0, 5, 10], [0, 5, 10]);
    const fit = compareEmpiricalData(m, r);
    expect(fit.comparisons).toHaveLength(1);
    const c = fit.comparisons[0];
    expect(c.rmse).toBe(0);
    expect(c.mae).toBe(0);
    expect(c.mape).toBe(0);
    expect(c.r2).toBe(1);
    expect(c.count).toBe(3);
  });

  test('computes non-zero error when model deviates', () => {
    const m = modelWithEvidence([{ time: 0, value: 0 }, { time: 10, value: 10 }]);
    const r = result([0, 5, 10], [0, 0, 0]);
    const fit = compareEmpiricalData(m, r);
    expect(fit.comparisons[0].rmse).toBeGreaterThan(0);
    expect(fit.comparisons[0].mae).toBe(5);
  });

  test('uses reference mode sketchData when present', () => {
    const m = {
      stocks: [{ id: 'pop', name: 'Population', units: 'people' }],
      referenceModes: [{ id: 'rm1', variableId: 'pop', description: 'Expected', sketchData: [{ time: 0, value: 0 }, { time: 10, value: 10 }] }],
      evidence: [],
      backingLinks: [],
      experimentDefaults: { stopTime: 10, outputVariables: ['pop'] },
    };
    const fit = compareEmpiricalData(m, result([0, 5, 10], [0, 5, 10]));
    expect(fit.comparisons[0].rmse).toBe(0);
  });

  test('uses linked empirical evidence when reference mode has no sketchData', () => {
    const m = {
      stocks: [{ id: 'pop', name: 'Population', units: 'people' }],
      referenceModes: [{ id: 'rm1', variableId: 'pop', description: 'Expected', evidenceId: 'ev1' }],
      evidence: [{ id: 'ev1', type: 'data', dataPoints: [{ time: 0, value: 0 }, { time: 10, value: 10 }] }],
      backingLinks: [],
      experimentDefaults: { stopTime: 10, outputVariables: ['pop'] },
    };
    const fit = compareEmpiricalData(m, result([0, 5, 10], [0, 5, 10]));
    expect(fit.comparisons[0].rmse).toBe(0);
  });

  test('summary aggregates across variables', () => {
    const m = {
      stocks: [
        { id: 'a', name: 'A', units: 'unit' },
        { id: 'b', name: 'B', units: 'unit' },
      ],
      evidence: [
        { id: 'ev1', type: 'data', dataPoints: [{ time: 0, value: 0 }, { time: 10, value: 10 }] },
        { id: 'ev2', type: 'data', dataPoints: [{ time: 0, value: 0 }, { time: 10, value: 10 }] },
      ],
      backingLinks: [
        { id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'stock', targetId: 'a' },
        { id: 'bl2', recordType: 'evidence', recordId: 'ev2', targetType: 'stock', targetId: 'b' },
      ],
      experimentDefaults: { stopTime: 10, outputVariables: ['a', 'b'] },
    };
    const r = { timeAxis: [0, 10], timeSeries: { a: [0, 10], b: [0, 10] } };
    const fit = compareEmpiricalData(m, r);
    expect(fit.comparisons).toHaveLength(2);
    expect(fit.summary.count).toBe(4);
  });
});
