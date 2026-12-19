import { test, expect } from 'vitest';
import { prepareAsk } from '../../src/llm/askContext.js';
test('bounds broad context and declares omitted facts without modifying the model', () => {
  const model = {name:'Large model', stocks:[], flows:[], auxiliaries:[], constants:[], causalLinks:[], evidence:Array.from({length:100},(_,i)=>({id:String(i),description:`Evidence ${i}`})), assumptions:[]};
  const r = prepareAsk(model, 'What is this model trying to do?');
  expect(r.prompt).toContain('92 additional evidence entries omitted');
  expect(r.prompt).not.toContain('Evidence 99');
  expect(model.evidence).toHaveLength(100);
  expect(r.prompt).not.toContain('2–3 significant figures');
});

const runnable = () => ({
  name: 'Staffing',
  stocks: [{ id: 's1', name: 'Staff', units: 'people', initialEquation: '10' }],
  flows: [{ id: 'f1', name: 'Hiring', units: 'people/month', equation: '1', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [], constants: [], causalLinks: [],
  tests: [{ id: 't1', label: 'Staff at the end', kind: 'recorded', variableId: 's1', metric: 'final', expected: 34, tolerance: 5, toleranceMode: 'percent' }],
  experimentDefaults: { startTime: 0, stopTime: 24, dt: 0.25, integrationMethod: 'rk4', timeUnit: 'months', stopWhen: { variableId: 's1', operator: '>=', threshold: 30 } },
});

test('Ask knows the time unit, run length, stop rule and tests before anything has been run', () => {
  const r = prepareAsk(runnable(), 'How long does this model run, and in what unit?');
  expect(r.prompt).toContain('Run settings: time unit months, from 0 to 24, step (dt) 0.25, rk4 integration');
  expect(r.prompt).toContain('The run ends early when Staff >= 30');
  expect(r.prompt).toContain('Tests recorded in the model (1): Staff at the end');
  expect(r.prompt).toContain('is not given here');
});

test('a unitless model is said to have no real time unit, and a model with no tests says so', () => {
  const m = { ...runnable(), tests: undefined, experimentDefaults: { startTime: 0, stopTime: 10, dt: 1, timeUnit: 'unitless' } };
  const r = prepareAsk(m, 'What is the time unit?');
  expect(r.prompt).toContain('unitless (no real time unit is set)');
  expect(r.prompt).toContain('The model records no tests.');
});

test('the settings are given for a question about one variable too', () => {
  const r = prepareAsk(runnable(), 'How is Staff calculated?');
  expect(r.prompt).toContain('Run settings: time unit months');
});
