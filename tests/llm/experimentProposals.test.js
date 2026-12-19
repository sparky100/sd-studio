import { describe, test, expect } from 'vitest';
import { resolveExperiments } from '../../src/llm/experimentProposals.js';
import { parseExperimentProposals, buildExperimentProposalsPrompt } from '../../src/llm/prompts.js';

const model = {
  name: 'Bass',
  stocks: [{ id: 's_cust', name: 'Customers', units: 'people', initialEquation: '0' }],
  flows: [{ id: 'f_adopt', name: 'Adoption', units: 'people/week', equation: 'a_rate' }],
  auxiliaries: [{ id: 'a_rate', name: 'Adoption rate', units: 'people/week', equation: 'p*Customers' }],
  constants: [
    { id: 'c_p', name: 'p', value: 0.03, units: '1/week' },
    { id: 'c_m', name: 'm', value: 0.4, units: '1/week' },
  ],
  goals: [],
  experimentDefaults: { timeUnit: 'week' },
};

describe('resolveExperiments — sensitivity proposals', () => {
  test('resolves names to ids and keeps a valid range', () => {
    const { runnable, dropped } = resolveExperiments(model, [
      { kind: 'sensitivity', title: 'Vary p', why: 'p drives take-off', parameter: 'p', min: 0.01, max: 0.06, output: 'Customers' },
    ]);
    expect(dropped).toEqual([]);
    expect(runnable).toHaveLength(1);
    expect(runnable[0]).toMatchObject({
      kind: 'sensitivity', parameterId: 'c_p', parameterName: 'p',
      outputId: 's_cust', outputName: 'Customers', min: 0.01, max: 0.06,
    });
  });

  test('a missing range falls back to ±50% of the parameter value', () => {
    const { runnable } = resolveExperiments(model, [
      { kind: 'sensitivity', parameter: 'm', output: 'Adoption', min: null, max: null },
    ]);
    expect(runnable[0]).toMatchObject({ parameterId: 'c_m', min: 0.2, max: 0.6 });
  });

  test('an inverted range is swapped', () => {
    const { runnable } = resolveExperiments(model, [
      { kind: 'sensitivity', parameter: 'p', min: 0.9, max: 0.1, output: 'Customers' },
    ]);
    expect(runnable[0]).toMatchObject({ min: 0.1, max: 0.9 });
  });

  test('an unknown parameter or output is dropped with a reason', () => {
    const { runnable, dropped } = resolveExperiments(model, [
      { kind: 'sensitivity', parameter: 'nope', min: 1, max: 2, output: 'Customers' },
      { kind: 'sensitivity', parameter: 'p', min: 1, max: 2, output: 'nope' },
    ]);
    expect(runnable).toEqual([]);
    expect(dropped).toHaveLength(2);
    expect(dropped[0].reason).toContain('nope');
  });

  test('a stock can be swept (its initial value)', () => {
    const { runnable } = resolveExperiments(model, [
      { kind: 'sensitivity', parameter: 'Customers', min: 0, max: 100, output: 'Adoption' },
    ]);
    expect(runnable[0]).toMatchObject({ parameterId: 's_cust' });
  });

  test('names match case-insensitively and trimmed', () => {
    const { runnable } = resolveExperiments(model, [
      { kind: 'sensitivity', parameter: ' P ', min: 1, max: 2, output: 'customers' },
    ]);
    expect(runnable[0]).toMatchObject({ parameterId: 'c_p', outputId: 's_cust' });
  });
});

describe('resolveExperiments — scenario proposals', () => {
  test('resolves overrides to ids and builds the by-id map', () => {
    const { runnable } = resolveExperiments(model, [
      { kind: 'scenario', title: 'Fast adoption', why: 'tests a stronger word of mouth', description: 'p and m doubled', overrides: [{ variable: 'p', value: 0.06 }, { variable: 'm', value: 0.8 }] },
    ]);
    expect(runnable[0]).toMatchObject({
      kind: 'scenario', name: 'Fast adoption', description: 'p and m doubled',
      overridesById: { c_p: 0.06, c_m: 0.8 },
    });
    expect(runnable[0].overrides).toHaveLength(2);
  });

  test('unknown override variables are skipped, and a proposal with none left is dropped', () => {
    const { runnable, dropped } = resolveExperiments(model, [
      { kind: 'scenario', name: 'x', overrides: [{ variable: 'gone', value: 1 }] },
      { kind: 'scenario', name: 'y', overrides: [{ variable: 'gone', value: 1 }, { variable: 'p', value: 2 }] },
    ]);
    expect(runnable).toHaveLength(1);
    expect(runnable[0].overridesById).toEqual({ c_p: 2 });
    expect(dropped).toHaveLength(1);
  });

  test('a missing name falls back to "Scenario"', () => {
    const { runnable } = resolveExperiments(model, [{ kind: 'scenario', overrides: [{ variable: 'p', value: 1 }] }]);
    expect(runnable[0].name).toBe('Scenario');
  });
});

describe('resolveExperiments — robustness', () => {
  test('caps the list and reports unknown kinds', () => {
    const many = Array.from({ length: 5 }, () => ({ kind: 'sensitivity', parameter: 'p', min: 1, max: 2, output: 'Customers' }));
    const { runnable } = resolveExperiments(model, many);
    expect(runnable).toHaveLength(3);
    const { dropped } = resolveExperiments(model, [{ kind: 'calibrate' }]);
    expect(dropped[0].reason).toContain('calibrate');
  });

  test('a non-array and non-object input never throws', () => {
    expect(resolveExperiments(model, null)).toEqual({ runnable: [], dropped: [] });
    expect(resolveExperiments(model, [null, 'x', 42]).dropped).toHaveLength(3);
  });
});

describe('parseExperimentProposals', () => {
  test('parses a bare JSON array and strips fences', () => {
    expect(parseExperimentProposals('[{"kind":"scenario"}]')).toHaveLength(1);
    expect(parseExperimentProposals('```json\n[{"kind":"scenario"}]\n```')).toHaveLength(1);
  });

  test('non-JSON answers an empty list', () => {
    expect(parseExperimentProposals('sure, here you go!')).toEqual([]);
    expect(parseExperimentProposals('')).toEqual([]);
    expect(parseExperimentProposals('{"not":"array"}')).toEqual([]);
  });
});

describe('buildExperimentProposalsPrompt', () => {
  test('offers the model\'s own override-able and output variable names', () => {
    const p = buildExperimentProposalsPrompt(model, { timeAxis: [0], timeSeries: {}, warnings: [] });
    expect(p).toContain('OVERRIDE-ABLE (separated by semicolons):\n<model_content>\np (now 0.03); m (now 0.4); Customers (now 0)\n</model_content>');
    expect(p).toContain('"kind": "sensitivity"|"scenario"');
    expect(p).toContain('Customers');
  });
});

describe('proposals stay inside the range the model allows', () => {
  const bounded = {
    ...model,
    constants: [
      { id: 'c_f', name: 'share', value: 0.4, min: 0.1, max: 0.9 },
      { id: 'c_sw', name: 'enable_policy', value: 0, isBoolean: true },
      { id: 'c_z', name: 'start_delay', value: 0 },
    ],
    stocks: [{ id: 's_cash', name: 'Cash', initialEquation: '100', nonNegative: true }],
  };
  const sweep = (parameter, min, max) => resolveExperiments(bounded, [{ kind: 'sensitivity', parameter, min, max, output: 'Adoption' }]);

  test('a sweep is clamped to the constant\'s own min and max', () => {
    expect(sweep('share', 0.05, 1.5).runnable[0]).toMatchObject({ min: 0.1, max: 0.9 });
    expect(sweep('share', 0.2, 0.6).runnable[0]).toMatchObject({ min: 0.2, max: 0.6 });
  });
  test('a sweep wholly outside the range becomes the range itself', () => {
    expect(sweep('share', 1.2, 2).runnable[0]).toMatchObject({ min: 0.1, max: 0.9 });
  });
  test('an on/off switch only goes between 0 and 1', () => {
    expect(sweep('enable_policy', -1, 3).runnable[0]).toMatchObject({ min: 0, max: 1 });
    expect(sweep('enable_policy', 0.2, 0.4).runnable[0]).toMatchObject({ min: 0, max: 1 });
  });
  test('a stock that cannot be negative is floored at zero', () => {
    expect(sweep('Cash', -50, 200).runnable[0]).toMatchObject({ min: 0, max: 200 });
  });
  test('a parameter at zero with no usable range still gets a sweep that varies', () => {
    const r = sweep('start_delay', undefined, undefined).runnable[0];
    expect(r.max).toBeGreaterThan(r.min);
  });
  test('scenario overrides are pulled inside the range too', () => {
    const { runnable } = resolveExperiments(bounded, [{ kind: 'scenario', overrides: [{ variable: 'share', value: 2 }, { variable: 'enable_policy', value: 0.5 }, { variable: 'Cash', value: -10 }], description: 'x' }]);
    expect(runnable[0].overrides.map(o => o.value)).toEqual([0.9, 1, 0]);
  });
});
