import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';

// experimentDefaults.stopWhen: end the run when one of the model's own
// variables crosses a value. The model computes the condition (and any latch);
// the engine only compares. These cases pin the step the rule fires on, the
// truncation, and the metadata a reader is told to trust.

function model(stopWhen, defaults = {}) {
  return {
    stocks: [{ id: 's', name: 'S', units: 'u', initialEquation: '0', nonNegative: false }],
    flows: [{ id: 'f', name: 'growth', units: 'u/year', equation: '1', sourceStockId: null, destStockId: 's', biflow: false }],
    auxiliaries: [{ id: 'a_half', name: 'half', units: 'u', equation: 'S / 2' }],
    constants: [],
    tableFunctions: [],
    causalLinks: [],
    goals: [],
    experimentDefaults: {
      startTime: 0, stopTime: 10, dt: 0.25, integrationMethod: 'euler',
      timeUnit: 'years', warmupPeriod: 0, seed: 1, stochasticTerms: false, outputVariables: [],
      ...(stopWhen === undefined ? {} : { stopWhen }),
      ...defaults,
    },
  };
}

const run = (stopWhen, defaults) => buildModel(model(stopWhen, defaults)).run();

describe('stop rule (experimentDefaults.stopWhen)', () => {
  test('a run with no rule reaches stopTime and reports stopped: null', () => {
    const r = run(undefined);
    expect(r.meta.stopped).toBeNull();
    expect(r.timeAxis.at(-1)).toBe(10);
    expect(r.meta.stepsRecorded).toBe(41);
  });

  test('the first step the rule holds is kept, and the run ends there', () => {
    // S = t, so S >= 5 first at t = 5 (step 20 of 40).
    const r = run({ variableId: 's', operator: '>=', threshold: 5 });
    expect(r.meta.stopped).toMatchObject({ variableId: 's', variable: 'S', operator: '>=', threshold: 5, time: 5, value: 5 });
    expect(r.timeAxis.at(-1)).toBe(5);
    expect(r.timeSeries.s.at(-1)).toBe(5);
    expect(r.finalState.s).toBe(5);
    expect(r.meta.stepsRecorded).toBe(r.timeAxis.length);
  });

  test('a rule that never holds does not truncate the run', () => {
    const r = run({ variableId: 's', operator: '>=', threshold: 99 });
    expect(r.meta.stopped).toBeNull();
    expect(r.timeAxis.at(-1)).toBe(10);
  });

  test('a rule true at the start records the start and stops there', () => {
    const r = run({ variableId: 's', operator: '>=', threshold: 0 });
    expect(r.timeAxis).toEqual([0]);
    expect(r.meta.stopped.time).toBe(0);
    expect(r.meta.stopped.value).toBe(0);
  });

  test('a condition met only on the final step is a completed run, not a stop', () => {
    const r = run({ variableId: 's', operator: '>=', threshold: 10 });
    expect(r.meta.stopped).toBeNull();
    expect(r.timeAxis.at(-1)).toBe(10);
  });

  test('a stop between saved steps records the state the rule fired on', () => {
    // S = t; save yearly, so t = 1, 2 … would be the recorded axis. The rule
    // fires at t = 2.25, which must still be the last point in the series.
    const r = run({ variableId: 's', operator: '>=', threshold: 2.1 }, { savePer: 1 });
    expect(r.timeAxis).toEqual([0, 1, 2, 2.25]);
    expect(r.meta.stopped.time).toBe(2.25);
    expect(r.meta.stopped.step).toBe(9);
  });

  test('an auxiliary may be the stop variable', () => {
    // half = S / 2 reaches 1 at t = 2.
    const r = run({ variableId: 'a_half', operator: '>=', threshold: 1 });
    expect(r.meta.stopped.variable).toBe('half');
    expect(r.timeAxis.at(-1)).toBe(2);
  });

  test('a flow may be the stop variable', () => {
    const r = run({ variableId: 'f', operator: '>=', threshold: 1 });
    expect(r.meta.stopped.variable).toBe('growth');
    expect(r.meta.stopped.time).toBe(0);
  });

  test('warmup is not tested: the rule fires once the run is past it', () => {
    const r = run({ variableId: 's', operator: '>=', threshold: 0 }, { warmupPeriod: 2 });
    expect(r.timeAxis).toEqual([2]);
    expect(r.meta.stopped.time).toBe(2);
  });

  test('an unknown variable fails the run with a clear message', () => {
    expect(() => run({ variableId: 'nope', operator: '>=', threshold: 1 })).toThrow(/Stop rule: unknown variable 'nope'/);
  });

  test('an unknown operator fails the run with a clear message', () => {
    expect(() => run({ variableId: 's', operator: '><', threshold: 1 })).toThrow(/Stop rule: unknown operator '><'/);
  });

  test('a non-numeric threshold fails the run with a clear message', () => {
    expect(() => run({ variableId: 's', operator: '>=', threshold: '5' })).toThrow(/threshold must be a finite number/);
  });

  test('a stopWhen that is not an object fails the run with a clear message', () => {
    expect(() => run('s')).toThrow(/stopWhen must be an object/);
  });
});
