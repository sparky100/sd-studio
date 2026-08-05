import { describe, test, expect } from 'vitest';
import { evaluateGoals } from '../../src/ui/execute/GoalsPanel.jsx';

function result() {
  return { timeSeries: { s1: [10, 20, 30] } };
}

describe('evaluateGoals', () => {
  test('evaluates the five known operators correctly', () => {
    const goals = [
      { id: 'g1', variableId: 's1', metric: 'stock final value', operator: '<', target: 100 },
      { id: 'g2', variableId: 's1', metric: 'stock final value', operator: '<=', target: 30 },
      { id: 'g3', variableId: 's1', metric: 'stock final value', operator: '>', target: 100 },
      { id: 'g4', variableId: 's1', metric: 'stock final value', operator: '>=', target: 30 },
      { id: 'g5', variableId: 's1', metric: 'stock final value', operator: '=', target: 30 },
    ];
    const evald = evaluateGoals(goals, result());
    expect(evald.find(g => g.id === 'g1').pass).toBe(true);
    expect(evald.find(g => g.id === 'g2').pass).toBe(true);
    expect(evald.find(g => g.id === 'g3').pass).toBe(false);
    expect(evald.find(g => g.id === 'g4').pass).toBe(true);
    expect(evald.find(g => g.id === 'g5').pass).toBe(true);
  });

  // Regression test for the Function()-constructor code-injection this
  // replaced (goals live in the freeform model_json blob and are writable
  // directly via the DB layer, bypassing the UI's <select>/type=number
  // constraints) — a malicious operator string must never execute, only
  // fail safe.
  test('a malicious operator string does not execute and fails safe', () => {
    globalThis.__pwned = false;
    const goals = [{
      id: 'g1', variableId: 's1', metric: 'stock final value',
      operator: '; globalThis.__pwned = true; //',
      target: 0,
    }];
    const evald = evaluateGoals(goals, result());
    expect(globalThis.__pwned).toBe(false);
    expect(evald[0].pass).toBe(false);
    expect(evald[0].evaluated).toBe(true);
    delete globalThis.__pwned;
  });

  test('a non-numeric target fails safe instead of throwing', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'stock final value', operator: '<', target: 'not-a-number' }];
    const evald = evaluateGoals(goals, result());
    expect(evald[0].pass).toBe(false);
    expect(evald[0].evaluated).toBe(true);
  });

  test("'stock peak' picks the maximum value in the series", () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'stock peak', operator: '>=', target: 25 }];
    const evald = evaluateGoals(goals, result());
    expect(evald[0].actual).toBe(30);
    expect(evald[0].pass).toBe(true);
  });

  // Regression: 'stock peak' used to spread the full series as Math.max
  // call arguments, which blows V8's call-stack limit past roughly 100k
  // elements — an ordinary outcome for a fine-timestep, long-horizon run,
  // not an edge case. Goals are evaluated on every run that has any.
  test("'stock peak' does not crash on a very long time series", () => {
    const longSeries = Array.from({ length: 200000 }, (_, i) => i % 1000);
    const goals = [{ id: 'g1', variableId: 's1', metric: 'stock peak', operator: '=', target: 999 }];
    const evald = evaluateGoals(goals, { timeSeries: { s1: longSeries } });
    expect(evald[0].actual).toBe(999);
    expect(evald[0].pass).toBe(true);
  });
});
