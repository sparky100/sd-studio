import { describe, expect, test } from 'vitest';
import { evaluateTrial, evaluateBatch, DIMENSIONS, GATES } from '../../scripts/phase5-scorecard.mjs';

const good = () => ({
  id: 'sir-describe-1',
  case: 'sir',
  workflow: 'describe',
  prompt: 'Create a closed SIR system.',
  providerModel: 'reviewed-model-version',
  appVersion: 'tested-app-version',
  responsePath: 'artifacts/sir-response.txt',
  modelPath: 'artifacts/sir-model.json',
  reviewer: 'human-reviewer',
  scores: Object.fromEntries(DIMENSIONS.map(key => [key, 2])),
  gates: Object.fromEntries(GATES.map(key => [key, true])),
});

describe('Phase 5 manual AI scorecard', () => {
  test('fully documented high-scoring trial passes', () => {
    expect(evaluateTrial(good())).toMatchObject({ status: 'pass', score: 12 });
  });

  test('no score is silently inferred when omitted', () => {
    const trial = good();
    delete trial.scores.equations;
    const result = evaluateTrial(trial);
    expect(result.status).toBe('pending');
    expect(result.score).toBeNull();
    expect(result.reasons).toContain('Not scored: equations.');
  });

  test('an unverified gate remains pending even with perfect scores', () => {
    const trial = good();
    trial.gates.simulation = null;
    expect(evaluateTrial(trial).status).toBe('pending');
  });

  test('a failure cannot be overridden by a high total', () => {
    const trial = good();
    trial.scores.equations = 0;
    expect(evaluateTrial(trial)).toMatchObject({ status: 'fail', score: 10 });
  });

  test('failed gates block passing regardless of score', () => {
    const trial = good();
    trial.gates.noInventedSources = false;
    expect(evaluateTrial(trial).status).toBe('fail');
  });

  test('threshold and invalid fields are enforced', () => {
    const low = good();
    low.scores.structure = 1;
    low.scores.equations = 1;
    low.scores.behaviour = 1;
    expect(evaluateTrial(low)).toMatchObject({ status: 'fail', score: 9 });

    const invalid = good();
    invalid.scores.equations = 3;
    expect(evaluateTrial(invalid).status).toBe('invalid');
    const missing = good();
    missing.modelPath = '';
    expect(evaluateTrial(missing).status).toBe('invalid');
  });

  test('batch totals keep pending and failures visible', () => {
    const pending = good();
    pending.id = 'pending-trial';
    pending.gates.validation = null;
    const failed = good();
    failed.id = 'failed-trial';
    failed.gates.conservation = false;
    expect(evaluateBatch([good(), pending, failed]).counts).toEqual({
      pass: 1, fail: 1, pending: 1, invalid: 0,
    });
    expect(() => evaluateBatch({})).toThrow(/array/);
  });
});
