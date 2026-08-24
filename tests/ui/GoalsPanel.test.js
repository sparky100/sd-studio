import { describe, test, expect } from 'vitest';
import { evaluateGoals, evaluateGoalsAcrossRuns } from '../../src/ui/execute/GoalsPanel.jsx';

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

  // 4E (FN-15): a subscripted variable's series is {element: value} objects
  // — final/mean/peak have no defined meaning across elements. The old
  // behaviour silently returned pass:false, evaluated:true, indistinguishable
  // from a genuinely-checked-and-failed goal.
  test('a subscripted variable with a scalar metric is reported as not evaluated (subscripted), not a silent false', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'stock final value', operator: '<', target: 100 }];
    const evald = evaluateGoals(goals, { timeSeries: { s1: [{ North: 10 }, { North: 20 }] } });
    expect(evald[0].evaluated).toBe(false);
    expect(evald[0].subscripted).toBe(true);
    expect(evald[0].pass).toBe(false);
  });
});

describe('evaluateGoals — always/never assertions (4E)', () => {
  function r(series, timeAxis) {
    return { timeSeries: { s1: series }, timeAxis };
  }

  test('always: passes when every step satisfies the condition', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'always', operator: '<', target: 100 }];
    const evald = evaluateGoals(goals, r([10, 50, 90], [0, 1, 2]));
    expect(evald[0].pass).toBe(true);
    expect(evald[0].violatedAt).toBeNull();
  });

  test('always: fails at the FIRST step that violates, reporting that time', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'always', operator: '<', target: 50 }];
    const evald = evaluateGoals(goals, r([10, 60, 90], [0, 1, 2]));
    expect(evald[0].pass).toBe(false);
    expect(evald[0].violatedAt).toBe(1);
    expect(evald[0].actual).toBe(60);
  });

  test('never: passes when the condition holds at no step', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'never', operator: '=', target: 0 }];
    const evald = evaluateGoals(goals, r([10, 20, 30], [0, 1, 2]));
    expect(evald[0].pass).toBe(true);
  });

  test('never: fails at the first step the condition DOES hold', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'never', operator: '<=', target: 0 }];
    const evald = evaluateGoals(goals, r([10, -5, 30], [0, 1, 2]));
    expect(evald[0].pass).toBe(false);
    expect(evald[0].violatedAt).toBe(1);
    expect(evald[0].actual).toBe(-5);
  });

  test('a subscripted (object-valued) series is checked per element, failing if ANY element violates', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'always', operator: '>=', target: 0 }];
    const series = [{ North: 10, South: 5 }, { North: 8, South: -1 }, { North: 6, South: 2 }];
    const evald = evaluateGoals(goals, r(series, [0, 1, 2]));
    expect(evald[0].pass).toBe(false);
    expect(evald[0].violatedAt).toBe(1);
    expect(evald[0].violatedElement).toBe('South');
  });

  test('a subscripted series with every element passing every step reports pass', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'always', operator: '>=', target: 0 }];
    const series = [{ North: 10, South: 5 }, { North: 8, South: 1 }];
    const evald = evaluateGoals(goals, r(series, [0, 1]));
    expect(evald[0].pass).toBe(true);
  });

  test('a malicious operator string on an assertion goal fails safe, never executes', () => {
    globalThis.__pwned2 = false;
    const goals = [{ id: 'g1', variableId: 's1', metric: 'always', operator: '; globalThis.__pwned2 = true; //', target: 0 }];
    const evald = evaluateGoals(goals, r([1, 2, 3], [0, 1, 2]));
    expect(globalThis.__pwned2).toBe(false);
    expect(evald[0].pass).toBe(false);
    delete globalThis.__pwned2;
  });
});

describe('evaluateGoalsAcrossRuns (4E)', () => {
  test('annotates each run in a batch with its own goalsEval', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'always', operator: '<', target: 50 }];
    const runResults = [
      { label: 'Baseline', result: { timeSeries: { s1: [10, 20] }, timeAxis: [0, 1] } },
      { label: 'High risk', result: { timeSeries: { s1: [10, 60] }, timeAxis: [0, 1] } },
    ];
    const annotated = evaluateGoalsAcrossRuns(goals, runResults, {});
    expect(annotated[0].goalsEval[0].pass).toBe(true);
    expect(annotated[1].goalsEval[0].pass).toBe(false);
  });

  test('a failed run (no result) gets an empty goalsEval, not a crash', () => {
    const goals = [{ id: 'g1', variableId: 's1', metric: 'always', operator: '<', target: 50 }];
    const runResults = [{ label: 'Errored', error: 'boom' }];
    const annotated = evaluateGoalsAcrossRuns(goals, runResults, {});
    expect(annotated[0].goalsEval).toEqual([]);
  });

  test('no goals at all still returns every run annotated with an empty goalsEval', () => {
    const runResults = [{ label: 'A', result: { timeSeries: {}, timeAxis: [] } }];
    expect(evaluateGoalsAcrossRuns([], runResults, {})).toEqual([{ label: 'A', result: { timeSeries: {}, timeAxis: [] }, goalsEval: [] }]);
  });
});
