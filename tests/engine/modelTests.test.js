// The model's own test suite (src/engine/modelTests.js).
//
// A goal says what must be true. A test says what the model DID, and is
// checked against every run — a regression test for the model itself.
import { describe, test, expect } from 'vitest';
import {
  testValue, toleranceOf, checkModelTests, testSummary, captureTest, testVariableName,
} from '../../src/engine/modelTests.js';

const result = {
  timeAxis: [0, 1, 2, 3],
  timeSeries: { s1: [10, 20, 30, 40], s2: [5, 5, 5, 5] },
  finalState: { s1: 40, s2: 5 },
  meta: {},
  warnings: [],
};

const model = {
  name: 'Test model',
  stocks: [{ id: 's1', name: 'Capacity', units: 'GW' }],
  flows: [{ id: 'f1', name: 'Build', units: 'GW/yr' }],
  auxiliaries: [],
  constants: [],
};

describe('testValue', () => {
  test('reads the final value', () => {
    expect(testValue(result, 's1', 'final')).toBe(40);
  });

  test('reads the mean', () => {
    expect(testValue(result, 's1', 'mean')).toBe(25);
  });

  test('reads the peak', () => {
    expect(testValue(result, 's1', 'peak')).toBe(40);
  });

  test('reads the value at the nearest recorded time', () => {
    expect(testValue(result, 's1', 'at', 1.4)).toBe(20);
    expect(testValue(result, 's1', 'at', 1.6)).toBe(30);
  });

  test('a variable the run did not record has no value', () => {
    expect(testValue(result, 'nope', 'final')).toBeNull();
  });

  // A subscripted variable's series entries are {element: value} objects,
  // and "the final value" has no single meaning across elements — so it
  // is null, and the test is reported as not evaluated rather than
  // silently failing.
  test('a subscripted variable has no single value', () => {
    const sub = { timeAxis: [0, 1], timeSeries: { s3: [{ North: 1, South: 2 }, { North: 3, South: 4 }] } };
    expect(testValue(sub, 's3', 'final')).toBeNull();
  });
});

describe('toleranceOf', () => {
  test('a percentage is of the expected value', () => {
    expect(toleranceOf({ expected: 200, tolerance: 5, toleranceMode: 'percent' })).toBe(10);
  });

  test('an absolute tolerance is the number itself', () => {
    expect(toleranceOf({ expected: 200, tolerance: 5, toleranceMode: 'absolute' })).toBe(5);
  });

  test('percent is the default mode', () => {
    expect(toleranceOf({ expected: 200, tolerance: 5 })).toBe(10);
  });

  test('a negative tolerance is read as its magnitude', () => {
    expect(toleranceOf({ expected: 200, tolerance: -5, toleranceMode: 'percent' })).toBe(10);
  });
});

describe('checkModelTests', () => {
  test('a value inside the tolerance passes', () => {
    const m = { ...model, tests: [{ id: 't1', label: 'Capacity', variableId: 's1', metric: 'final', expected: 40, tolerance: 1, toleranceMode: 'percent' }] };
    const [o] = checkModelTests(m, result);
    expect(o.passed).toBe(true);
    expect(o.evaluated).toBe(true);
    expect(o.actual).toBe(40);
    expect(o.deviation).toBe(0);
  });

  test('a value outside the tolerance fails, and says by how much', () => {
    const m = { ...model, tests: [{ id: 't1', label: 'Capacity', variableId: 's1', metric: 'final', expected: 50, tolerance: 5, toleranceMode: 'percent' }] };
    const [o] = checkModelTests(m, result);
    expect(o.passed).toBe(false);
    expect(o.deviation).toBe(-10);
    expect(o.deviationPct).toBe(-20);
  });

  test('a test on a variable the run did not record is not evaluated, not failed', () => {
    const m = { ...model, tests: [{ id: 't1', label: 'Gone', variableId: 'nope', metric: 'final', expected: 1, tolerance: 1, toleranceMode: 'percent' }] };
    const [o] = checkModelTests(m, result);
    expect(o.evaluated).toBe(false);
    expect(o.passed).toBe(false);
  });

  test('a subscripted variable is not evaluated either', () => {
    const sub = { timeAxis: [0, 1], timeSeries: { s3: [{ North: 1 }, { North: 3 }] } };
    const m = { ...model, tests: [{ id: 't1', variableId: 's3', metric: 'final', expected: 3, tolerance: 1, toleranceMode: 'percent' }] };
    const [o] = checkModelTests(m, sub);
    expect(o.evaluated).toBe(false);
  });

  test('a model with no tests has nothing to check', () => {
    expect(checkModelTests(model, result)).toEqual([]);
  });

  test('no result means nothing was checked', () => {
    const m = { ...model, tests: [{ id: 't1', variableId: 's1', metric: 'final', expected: 40 }] };
    expect(checkModelTests(m, null)).toEqual([]);
  });
});

describe('testSummary', () => {
  test('counts passed, failed and unevaluated separately', () => {
    const outcomes = [
      { evaluated: true, passed: true },
      { evaluated: true, passed: false },
      { evaluated: false, passed: false },
    ];
    expect(testSummary(outcomes)).toEqual({ passed: 1, failed: 1, unevaluated: 1, total: 3 });
  });
});

describe('captureTest', () => {
  test('records the run’s current value as the expected one', () => {
    const test = captureTest(model, result, { id: 't1', variableId: 's1', metric: 'final' });
    expect(test.expected).toBe(40);
    expect(test.label).toBe('Capacity — final value');
  });

  test('a recorded test passes against the run it came from', () => {
    const test = captureTest(model, result, { id: 't1', variableId: 's1', metric: 'final' });
    const [o] = checkModelTests({ ...model, tests: [test] }, result);
    expect(o.passed).toBe(true);
  });

  test('nothing is recorded for a variable with no single value', () => {
    const sub = { timeAxis: [0, 1], timeSeries: { s3: [{ North: 1 }, { North: 3 }] } };
    expect(captureTest(model, sub, { id: 't1', variableId: 's3', metric: 'final' })).toBeNull();
  });

  test('the label can be given, and the tolerance and mode default sensibly', () => {
    const test = captureTest(model, result, { id: 't1', variableId: 's1', metric: 'final', label: 'Capacity by 2050' });
    expect(test.label).toBe('Capacity by 2050');
    expect(test.toleranceMode).toBe('percent');
  });
});

describe('testVariableName', () => {
  test('finds a variable by id, whatever its kind', () => {
    expect(testVariableName(model, 's1')).toBe('Capacity');
    expect(testVariableName(model, 'f1')).toBe('Build');
  });

  test('falls back to the id', () => {
    expect(testVariableName(model, 'nope')).toBe('nope');
  });
});
