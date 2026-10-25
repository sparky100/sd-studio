import { describe, test, expect } from 'vitest';
import { evaluateGoals } from '../../src/engine/goalsEvaluation.js';

// A subscripted variable's series is one { element: value } object per
// step. A goal may name one element; without one, the summary metrics
// still have no single value and the assertion metrics check every
// element.
const result = {
  timeAxis: [0, 1, 2],
  timeSeries: {
    customers: [
      { East: 10, West: 100 },
      { East: 20, West: 110 },
      { East: 30, West: 120 },
    ],
  },
};

describe('evaluateGoals — one element', () => {
  test('a final-value goal reads the element it names', () => {
    const [g] = evaluateGoals([
      { id: 'g', variableId: 'customers', element: 'East', metric: 'stock final value', operator: '=', target: 30 },
    ], result);
    expect(g.evaluated).toBe(true);
    expect(g.actual).toBe(30);
    expect(g.pass).toBe(true);
  });

  test('a mean goal reads the element it names', () => {
    const [g] = evaluateGoals([
      { id: 'g', variableId: 'customers', element: 'West', metric: 'stock mean', operator: '=', target: 110 },
    ], result);
    expect(g.actual).toBe(110);
    expect(g.pass).toBe(true);
  });

  test('an element the run does not carry is not evaluated', () => {
    const [g] = evaluateGoals([
      { id: 'g', variableId: 'customers', element: 'Nope', metric: 'stock final value', operator: '>', target: 0 },
    ], result);
    expect(g.evaluated).toBe(false);
    expect(g.elementMissing).toBe(true);
  });

  test('a whole-variable final value on a subscripted variable is still not evaluated', () => {
    const [g] = evaluateGoals([
      { id: 'g', variableId: 'customers', metric: 'stock final value', operator: '>', target: 0 },
    ], result);
    expect(g.evaluated).toBe(false);
    expect(g.subscripted).toBe(true);
  });
});

describe('evaluateGoals — assertions on one element', () => {
  test('always checks only the named element', () => {
    const [east] = evaluateGoals([
      { id: 'g', variableId: 'customers', element: 'East', metric: 'always', operator: '>', target: 50 },
    ], result);
    expect(east.evaluated).toBe(true);
    expect(east.pass).toBe(false);
    expect(east.violatedElement).toBe('East');
    expect(east.violatedAt).toBe(0);

    const [west] = evaluateGoals([
      { id: 'g', variableId: 'customers', element: 'West', metric: 'always', operator: '>', target: 50 },
    ], result);
    expect(west.pass).toBe(true);
  });

  test('a missing element is not evaluated, not violated', () => {
    const [g] = evaluateGoals([
      { id: 'g', variableId: 'customers', element: 'Nope', metric: 'always', operator: '>', target: 0 },
    ], result);
    expect(g.evaluated).toBe(false);
    expect(g.elementMissing).toBe(true);
  });
});
