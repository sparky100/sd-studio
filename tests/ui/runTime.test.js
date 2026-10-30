import { describe, test, expect } from 'vitest';
import {
  formatDuration, stepsPerRun, valuesPerEvaluation, evaluationsPerRun,
  runCostNote, progressText, heavyRunHint, HEAVY_RUN_EVALUATIONS,
} from '../../src/ui/execute/runTime.js';

const scalarModel = {
  stocks: [{ id: 's1', name: 'S' }],
  flows: [{ id: 'f1', name: 'F' }],
  auxiliaries: [{ id: 'a1', name: 'A' }],
};
const arrayedModel = {
  subscriptRanges: [{ id: 'seg', elements: ['a', 'b', 'c', 'd'] }, { id: 'reg', elements: ['n', 's'] }],
  stocks: [{ id: 's1', name: 'S', subscripts: ['seg'] }],
  flows: [{ id: 'f1', name: 'F', subscripts: ['seg', 'reg'] }],
  auxiliaries: [{ id: 'a1', name: 'A' }],
};

describe('formatDuration', () => {
  test.each([
    [400, 'under a second'], [4200, '4 s'], [59_400, '59 s'],
    [80_000, '1 min 20 s'], [120_000, '2 min'], [12 * 60_000 + 20_000, '12 min'],
  ])('%d ms → %s', (ms, text) => expect(formatDuration(ms)).toBe(text));
});

describe('stepsPerRun', () => {
  test('counts steps from start to stop', () => {
    expect(stepsPerRun({ startTime: 0, stopTime: 5, dt: 1 / 1664 })).toBe(8320);
    expect(stepsPerRun({ startTime: 10, stopTime: 20, dt: 0.5 })).toBe(20);
  });
  test('uses the same defaults as a run (stop 100, DT 0.25)', () => {
    expect(stepsPerRun({})).toBe(400);
  });
  test('null for settings that cannot run', () => {
    expect(stepsPerRun({ stopTime: 10, dt: -1 })).toBeNull();
    expect(stepsPerRun({ startTime: 10, stopTime: 5, dt: 1 })).toBeNull();
  });
});

describe('equation evaluations', () => {
  test('one value per scalar variable, one per element of an arrayed one', () => {
    expect(valuesPerEvaluation(scalarModel)).toBe(3);
    expect(valuesPerEvaluation(arrayedModel)).toBe(4 + 8 + 1);
  });
  test('RK4 evaluates four times a step, Euler once', () => {
    expect(evaluationsPerRun(scalarModel, 100, 'rk4')).toBe(1200);
    expect(evaluationsPerRun(scalarModel, 100, 'euler')).toBe(300);
  });
});

describe('runCostNote', () => {
  test('a small untimed model: just the step count, not heavy', () => {
    const note = runCostNote(scalarModel, { stopTime: 10, dt: 0.25 });
    expect(note.heavy).toBe(false);
    expect(note.estimateMs).toBeNull();
    expect(note.text).toBe('40 steps per run.');
  });

  test('an untimed model is heavy from its evaluation count alone', () => {
    const steps = Math.ceil(HEAVY_RUN_EVALUATIONS / 13);
    const note = runCostNote(arrayedModel, { stopTime: steps, dt: 1, integrationMethod: 'euler' });
    expect(note.heavy).toBe(true);
    expect(note.text).toMatch(/expect a long run/);
  });

  test('a timed run scales its measured time to the new settings', () => {
    const last = { stepsTotal: 1000, integrationMethod: 'euler', wallClockMs: 6000 };
    const note = runCostNote(arrayedModel, { stopTime: 2000, dt: 1, integrationMethod: 'euler' }, last);
    expect(note.estimateMs).toBe(12000);
    expect(note.heavy).toBe(true);
    expect(note.text).toMatch(/^2,000 steps per run, about 12 s a run on this device\. Each slider change/);
    // Switching to RK4 is four times the work.
    expect(runCostNote(arrayedModel, { stopTime: 1000, dt: 1, integrationMethod: 'rk4' }, last).estimateMs).toBe(24000);
  });

  test('a measured quick run is not heavy, whatever its evaluation count', () => {
    const last = { stepsTotal: 1000, integrationMethod: 'euler', wallClockMs: 50 };
    const note = runCostNote(arrayedModel, { stopTime: 1000, dt: 1, integrationMethod: 'euler' }, last);
    expect(note.heavy).toBe(false);
    expect(note.text).toBe('1,000 steps per run, under a second a run on this device.');
  });
});

describe('heavyRunHint', () => {
  test('only for a heavy run', () => {
    expect(heavyRunHint(null)).toBeNull();
    expect(heavyRunHint({ heavy: false })).toBeNull();
    expect(heavyRunHint({ heavy: true, estimateMs: 25_000 })).toBe('Long run: about 25 s');
    expect(heavyRunHint({ heavy: true, estimateMs: null })).toBe('Long run: this may take a while');
  });
});

describe('progressText', () => {
  test('just the step at first', () => {
    expect(progressText({ done: 100, total: 8320, elapsedMs: 300 })).toBe('Step 100 of 8,320');
  });
  test('time left once there is enough to go on', () => {
    expect(progressText({ done: 2080, total: 8320, elapsedMs: 6000 })).toBe('Step 2,080 of 8,320 · about 18 s left');
    expect(progressText({ done: 8300, total: 8320, elapsedMs: 20_000 })).toBe('Step 8,300 of 8,320 · almost done');
  });
  test('nothing without progress', () => {
    expect(progressText(null)).toBeNull();
  });
});
