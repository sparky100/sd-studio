// A model's own test suite.
//
// A goal says what MUST be true: "emissions stay below 5 by 2050". A
// test says what the model DID: "capacity came out at 100 GW". The
// second is a regression test for the model itself — record the value
// once, and every later run is checked against it. If a change moves
// the number, the test goes red and the modeller knows why.
//
// Nothing in the field does this. Vensim's Reality Check is a
// structural gate on the model (is it well formed, are the equations
// sound), not a record of what the model produced, and no tool checks a
// model's *output* against a stored expectation. It is the same idea as
// a unit test in software, applied to a simulation: the model's
// behaviour is pinned, so a change that alters it is visible rather
// than discovered later.
//
// The tests live in the model JSON (`model.tests`), so they travel with
// the model, version with it, and export with it.
//
// Pure: no React, no DOM, no Supabase, no Math.random (the engine's
// determinism rule — see tests/engine/determinism.test.js). The id and
// the capture timestamp are supplied by the caller, so nothing here
// depends on when it was run.

export const TEST_METRICS = ['final', 'mean', 'peak', 'at'];

export const TEST_METRIC_LABEL = {
  final: 'final value',
  mean: 'mean',
  peak: 'peak',
  at: 'value at time',
};

// How a tolerance is read.
export const TOLERANCE_MODES = ['percent', 'absolute'];

// The value of a variable under a metric.
//
// A subscripted variable's series entries are {element: value} objects,
// and "the final value" has no single meaning across elements — so
// null is returned, and the test is reported as not evaluated rather
// than silently failing. That is the same rule evaluateGoals follows.
export function testValue(result, variableId, metric = 'final', time) {
  const series = result?.timeSeries?.[variableId];
  if (!series || series.length === 0) return null;
  const numbers = series.filter(v => typeof v === 'number' && Number.isFinite(v));

  if (metric === 'mean') {
    if (numbers.length === 0) return null;
    return numbers.reduce((a, b) => a + b, 0) / numbers.length;
  }
  if (metric === 'peak') {
    if (numbers.length === 0) return null;
    return numbers.reduce((a, b) => Math.max(a, b), -Infinity);
  }
  if (metric === 'at') {
    const axis = result.timeAxis || [];
    if (axis.length === 0 || typeof time !== 'number') return null;
    // The recorded step nearest the given time.
    let best = -1;
    let bestDelta = Infinity;
    for (let i = 0; i < axis.length; i++) {
      const delta = Math.abs(axis[i] - time);
      if (delta < bestDelta) { bestDelta = delta; best = i; }
    }
    const v = best >= 0 ? series[best] : null;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }
  // 'final'
  const last = series[series.length - 1];
  return typeof last === 'number' && Number.isFinite(last) ? last : null;
}

// The tolerance as an absolute number.
//
// A percentage is the natural default for a system dynamics model, where
// values span orders of magnitude; an absolute one is for a hard bound.
// A percentage of zero is zero, so an expected value of zero needs the
// absolute mode — which is why the mode is explicit rather than
// inferred.
export function toleranceOf(test) {
  const mode = test?.toleranceMode === 'absolute' ? 'absolute' : 'percent';
  const raw = Number(test?.tolerance);
  if (!Number.isFinite(raw)) return 0;
  if (mode === 'absolute') return Math.abs(raw);
  const expected = Number(test?.expected);
  if (!Number.isFinite(expected)) return 0;
  return Math.abs(expected) * Math.abs(raw) / 100;
}

/**
 * Checks a model's tests against a run.
 *
 * Returns one entry per test, in the model's own order, with the
 * verdict, the actual value, the expected one, and the deviation.
 * A test that could not be evaluated (the variable is gone, it is
 * subscripted, the run did not record it) comes back with
 * `evaluated: false` — which is not the same as having failed.
 */
export function checkModelTests(model, result) {
  const tests = model?.tests || [];
  if (!result) return [];

  return tests.map(test => {
    const base = {
      id: test.id,
      label: test.label || '',
      variableId: test.variableId,
      metric: test.metric || 'final',
      time: test.time,
      expected: test.expected,
      tolerance: test.tolerance,
      toleranceMode: test.toleranceMode === 'absolute' ? 'absolute' : 'percent',
      actual: null,
      passed: false,
      evaluated: false,
      deviation: null,
      deviationPct: null,
    };
    if (!test.variableId) return base;

    const actual = testValue(result, test.variableId, base.metric, test.time);
    const expected = Number(test.expected);
    if (actual === null || !Number.isFinite(expected)) return base;

    const deviation = actual - expected;
    const tolerance = toleranceOf(test);
    return {
      ...base,
      actual,
      evaluated: true,
      passed: Math.abs(deviation) <= tolerance + 1e-9,
      deviation,
      deviationPct: expected !== 0 ? (deviation / Math.abs(expected)) * 100 : null,
    };
  });
}

/**
 * Counts the verdicts.
 *
 * `failed` is what a reader cares about; `unevaluated` is reported
 * separately, because a test that could not be checked is a gap in the
 * suite, not a failure of the model.
 */
export function testSummary(outcomes) {
  const list = outcomes || [];
  let passed = 0;
  let failed = 0;
  let unevaluated = 0;
  for (const o of list) {
    if (!o.evaluated) unevaluated++;
    else if (o.passed) passed++;
    else failed++;
  }
  return { passed, failed, unevaluated, total: list.length };
}

// The name of a variable, for a label.
export function testVariableName(model, variableId) {
  for (const kind of ['stocks', 'flows', 'auxiliaries', 'constants']) {
    const found = (model?.[kind] || []).find(v => v.id === variableId);
    if (found) return found.name;
  }
  return variableId || '';
}

/**
 * Builds a test from a run's current value.
 *
 * This is how a test is created: run the model, record what it gave,
 * and every later run is checked against it. The caller supplies the
 * id and the capture timestamp, so this stays deterministic.
 *
 * Returns null when the value cannot be read (a subscripted variable,
 * a variable the run did not record) — there is nothing to record, and
 * a test with no expected value would be a test that could never pass.
 */
export function captureTest(model, result, {
  id,
  variableId,
  metric = 'final',
  time,
  label,
  tolerance = 1,
  toleranceMode = 'percent',
  capturedAt = null,
} = {}) {
  const value = testValue(result, variableId, metric, time);
  if (value === null || typeof value !== 'number' || !Number.isFinite(value)) return null;
  const name = testVariableName(model, variableId);
  const metricLabel = TEST_METRIC_LABEL[metric] || metric;
  const defaultLabel = metric === 'at' && typeof time === 'number'
    ? `${name} at t=${time}`
    : `${name} — ${metricLabel}`;
  return {
    id: id || `${variableId}:${metric}`,
    label: label || defaultLabel,
    variableId,
    metric,
    ...(metric === 'at' ? { time } : {}),
    expected: value,
    tolerance,
    toleranceMode: toleranceMode === 'absolute' ? 'absolute' : 'percent',
    ...(capturedAt ? { capturedAt } : {}),
  };
}
