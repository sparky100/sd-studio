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

import { elementVariableName } from './subscriptUtils.js';
import { checkBalanceTest, checkStockBalanceTest } from './balanceChecks.js';

export const TEST_METRICS = ['final', 'mean', 'peak', 'at'];

export const TEST_METRIC_LABEL = {
  final: 'final value',
  mean: 'mean',
  peak: 'peak',
  at: 'value at time',
};

// How a tolerance is read.
export const TOLERANCE_MODES = ['percent', 'absolute'];

// What a variable measured under a metric, and why when there is no
// usable number.
//
//   ok           — `value` is the measure
//   non-finite   — the run produced NaN or Infinity where the measure
//                  looks. That is the model breaking, so a test on it
//                  FAILS; reporting it as "not evaluated" would hide the
//                  worst regression a test suite can catch.
//   outside      — an 'at' time outside the run (a horizon that has since
//                  been shortened, say). Snapping to the nearest step
//                  would check the wrong time and report it as a verdict.
//   subscripted  — the entries are {element: value} objects: "the final
//                  value" has no single meaning across elements (the rule
//                  evaluateGoals follows too).
//   missing      — the run did not record the variable.
//   missing-element — the test names an element the run does not carry
//                  (the element was renamed or removed, or the variable
//                  is not subscripted at all).
//
// The numeric series a metric is read from. A scalar variable's series is
// already numeric. A subscripted variable's entries are { element: value }
// objects: with an element named, that element's value at each step; with
// no element, there is no single series (the old behaviour).
function numericSeries(series, element) {
  const objectValued = series.some(v => v !== null && typeof v === 'object');
  if (!objectValued) {
    // Asking for an element of a variable that has none is a stale or
    // misconfigured test, not a failed one.
    return element ? { values: null, status: 'missing-element' } : { values: series, status: null };
  }
  if (!element) return { values: null, status: 'subscripted' };
  const present = series.some(v => v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, element));
  if (!present) return { values: null, status: 'missing-element' };
  return {
    values: series.map(v => (v && typeof v === 'object' ? v[element] : undefined)),
    status: null,
  };
}

export function testMeasure(result, variableId, metric = 'final', time, element = null) {
  const series = result?.timeSeries?.[variableId];
  if (!series || series.length === 0) return { value: null, status: 'missing' };

  const { values, status } = numericSeries(series, element);
  if (status) return { value: null, status };

  // A stored run keeps NaN/Infinity as null (JSON has neither), so null
  // counts as non-finite too.
  const finite = v => typeof v === 'number' && Number.isFinite(v);

  if (metric === 'mean' || metric === 'peak') {
    if (!values.every(finite)) return { value: null, status: 'non-finite' };
    const value = metric === 'mean'
      ? values.reduce((a, b) => a + b, 0) / values.length
      : values.reduce((a, b) => Math.max(a, b), -Infinity);
    return { value, status: 'ok' };
  }
  if (metric === 'at') {
    const axis = result.timeAxis || [];
    if (axis.length === 0 || typeof time !== 'number' || !Number.isFinite(time)) return { value: null, status: 'missing' };
    // Half a recording interval of slack at each end, so a time that
    // falls between the last two steps still reads its nearest one.
    const half = axis.length > 1 ? Math.abs(axis[1] - axis[0]) / 2 : 0;
    const lo = Math.min(axis[0], axis[axis.length - 1]);
    const hi = Math.max(axis[0], axis[axis.length - 1]);
    if (time < lo - half - 1e-9 || time > hi + half + 1e-9) return { value: null, status: 'outside' };
    let best = 0;
    let bestDelta = Infinity;
    for (let i = 0; i < axis.length; i++) {
      const delta = Math.abs(axis[i] - time);
      if (delta < bestDelta) { bestDelta = delta; best = i; }
    }
    const v = values[best];
    return finite(v) ? { value: v, status: 'ok' } : { value: null, status: 'non-finite' };
  }
  // 'final'
  const last = values[values.length - 1];
  return finite(last) ? { value: last, status: 'ok' } : { value: null, status: 'non-finite' };
}

// The value of a variable under a metric, or null when there is no
// usable number (see testMeasure for why).
export function testValue(result, variableId, metric = 'final', time, element = null) {
  const m = testMeasure(result, variableId, metric, time, element);
  return m.status === 'ok' ? m.value : null;
}

// A test that belongs to a sub-model run on its own (ADR-042) rather than
// to the whole model.
export function isScopedTest(test) {
  return !!test?.subModelId;
}

// Why a test has no verdict, or failed without a number, in words.
export const TEST_REASON_LABEL = {
  'non-finite': 'the model produced NaN or Infinity',
  outside: 'that time is outside the run',
  subscripted: 'a subscripted variable has no single value',
  'missing-element': 'that element is not in this run',
  missing: 'the run did not record this variable',
  'no-variable': 'no variable chosen',
  'no-expected': 'no expected value',
  'run-failed': 'the sub-model would not run on its own',
  balance: 'the two sides differ by more than the tolerance',
  clamp: 'a stock was clamped to stay non-negative',
  'missing-variable': 'the variable is not in this model',
  'needs-element': 'a subscripted side needs an element',
  'not-subscripted': 'SUM expects a subscripted variable',
  'no-elements': 'the subscript range has no elements',
  'no-spec': 'the check is not configured',
};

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
 * subscripted, the run did not record it, an 'at' time outside the run)
 * comes back with `evaluated: false` — which is not the same as having
 * failed. A run that produced NaN or Infinity where the test looks DOES
 * fail: that is the model breaking. `reason` says which, in
 * TEST_REASON_LABEL's terms.
 */
export function checkModelTests(model, result) {
  // A test scoped to a sub-model (ADR-042) is about that sub-model run on
  // its own with its inputs driven, so checking it against the whole
  // model's run would report a verdict about a different thing.
  // src/engine/subModelTests.js runs those.
  const tests = (model?.tests || []).filter(t => !isScopedTest(t));
  if (!result) return [];

  return tests.map(test => {
    if (test.kind === 'balance') return checkBalanceTest(model, result, test);
    if (test.kind === 'stock_balance') return checkStockBalanceTest(model, result, test);
    if (test.kind && test.kind !== 'recorded') {
      return { id: test.id, label: test.label || '', kind: test.kind, evaluated: false, passed: false, reason: 'no-spec' };
    }

    const base = {
      id: test.id,
      label: test.label || '',
      variableId: test.variableId,
      // A test on one element of a subscripted variable; null/absent
      // means the whole variable (and, for a subscripted one, no single
      // value).
      element: test.element || null,
      kind: test.kind || 'recorded',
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
      reason: null,
    };
    if (!test.variableId) return { ...base, reason: 'no-variable' };

    const expected = Number(test.expected);
    if (!Number.isFinite(expected)) return { ...base, reason: 'no-expected' };
    const measure = testMeasure(result, test.variableId, base.metric, test.time, base.element);
    // The model broke: a verdict, and a failing one.
    if (measure.status === 'non-finite') return { ...base, evaluated: true, passed: false, reason: 'non-finite' };
    if (measure.status !== 'ok') return { ...base, reason: measure.status };

    const actual = measure.value;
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

// The name of a variable, for a label. With an element, "Name[East]".
export function testVariableName(model, variableId, element = null) {
  for (const kind of ['stocks', 'flows', 'auxiliaries', 'constants']) {
    const found = (model?.[kind] || []).find(v => v.id === variableId);
    if (found) return elementVariableName(found.name, element);
  }
  return elementVariableName(variableId || '', element);
}

/**
 * Builds a test from a run's current value.
 *
 * This is how a test is created: run the model, record what it gave,
 * and every later run is checked against it. The caller supplies the
 * id and the capture timestamp, so this stays deterministic.
 *
 * Returns null when the value cannot be read (a subscripted variable
 * with no element named, a variable the run did not record) — there is
 * nothing to record, and a test with no expected value would be a test
 * that could never pass.
 */
export function captureTest(model, result, {
  id,
  variableId,
  element = null,
  metric = 'final',
  time,
  label,
  tolerance = 1,
  toleranceMode = 'percent',
  capturedAt = null,
} = {}) {
  const value = testValue(result, variableId, metric, time, element);
  if (value === null || typeof value !== 'number' || !Number.isFinite(value)) return null;
  const name = testVariableName(model, variableId, element);
  const metricLabel = TEST_METRIC_LABEL[metric] || metric;
  const defaultLabel = metric === 'at' && typeof time === 'number'
    ? `${name} at t=${time}`
    : `${name} — ${metricLabel}`;
  return {
    id: id || `${variableId}:${element || ''}:${metric}`,
    label: label || defaultLabel,
    variableId,
    ...(element ? { element } : {}),
    metric,
    ...(metric === 'at' ? { time } : {}),
    expected: value,
    tolerance,
    toleranceMode: toleranceMode === 'absolute' ? 'absolute' : 'percent',
    ...(capturedAt ? { capturedAt } : {}),
  };
}

// What a run depends on: the model's variables, subscripts and run
// settings — not its layout, notes, evidence or tests. Two models with the
// same signature give the same run, so a run is current for a model when
// the signatures match. (Recording a test changes the model but not its
// signature, so it does not make the run look out of date.)
export function simulationSignature(model) {
  if (!model) return '';
  const m = model;
  return JSON.stringify([
    m.stocks || [], m.flows || [], m.auxiliaries || [], m.constants || [],
    m.tableFunctions || [], m.subscriptRanges || [], m.experimentDefaults || {},
  ]);
}
