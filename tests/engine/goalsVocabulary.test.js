import { describe, test, expect } from 'vitest';
import { evaluateGoals, GOAL_METRICS, GOAL_OPERATORS } from '../../src/engine/goalsEvaluation.js';
import { buildAIDesignerPrompt, buildPromptPackText } from '../../src/llm/prompts.js';
import { responseFormatInstructions } from '../../src/llm/interview/sharedInstructions.js';

const result = { timeAxis: [0, 1, 2], timeSeries: { s: [1, 9, 4] } };

describe('goal metrics', () => {
  test('every listed metric is scored', () => {
    for (const metric of GOAL_METRICS) {
      const [ev] = evaluateGoals([{ id: 'g', variableId: 's', metric, operator: '<', target: 100 }], result, {});
      expect(ev.evaluated).toBe(true);
      expect(ev.unknownMetric).toBeUndefined();
    }
  });
  test('stock peak reads the maximum, not the final value', () => {
    const [ev] = evaluateGoals([{ id: 'g', variableId: 's', metric: 'stock peak', operator: '<', target: 5 }], result, {});
    expect(ev.actual).toBe(9);
    expect(ev.pass).toBe(false);
  });
  test('a metric the evaluator does not know is not scored as the final value', () => {
    const [ev] = evaluateGoals([{ id: 'g', variableId: 's', metric: 'max', operator: '<', target: 5 }], result, {});
    expect(ev.evaluated).toBe(false);
    expect(ev.unknownMetric).toBe(true);
    expect(ev.pass).toBe(false);
  });
});

describe('goal vocabulary reaches every prompt', () => {
  const describePrompt = buildAIDesignerPrompt('Model a bathtub', {}, []);
  test('in-app Describe lists the metrics and operators', () => {
    expect(describePrompt).toContain(`exactly one of: ${GOAL_METRICS.join(', ')}`);
    expect(describePrompt).toContain(`one of ${GOAL_OPERATORS.join(', ')}`);
  });
  test('the pack lists them once, through the shared guide', () => {
    const pack = buildPromptPackText();
    expect(pack).toContain(`Metrics: ${GOAL_METRICS.join(', ')}.`);
    expect(pack).not.toContain('exactly one of: always');
  });
  test('Interview offers every metric, including always and never', () => {
    const text = responseFormatInstructions();
    for (const m of GOAL_METRICS) expect(text).toContain(`"${m}"`);
  });
});
