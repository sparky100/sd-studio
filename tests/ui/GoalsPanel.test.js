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
});
