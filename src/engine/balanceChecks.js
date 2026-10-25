// Conservation checks for a model's own test suite.
//
// A `balance` test compares two series over a run — typically an
// independently computed total against the sum of its segments:
//
//   total_customers  =  SUM(customers)
//
// The engine already integrates a stock from its flows; the one place that
// balance can break is the non-negative clamp (an outflow limited to what
// the stock could supply). A `stock_balance` test reports that as a
// failure, so a model can say "this stock's flows balance" rather than
// relying on someone noticing the warning.
//
// Pure: no React/DOM/Supabase. The tolerance is applied per recorded step
// (or at the end), and the worst gap is reported with its time.

import { getSubscripts, elementsOfSubscripts, elementVariableName } from './subscriptUtils.js';

function findVariable(model, id) {
  for (const kind of ['stocks', 'flows', 'auxiliaries', 'constants']) {
    const found = (model?.[kind] || []).find(v => v.id === id);
    if (found) return found;
  }
  return null;
}

function rangeMap(model) {
  return Object.fromEntries((model?.subscriptRanges || []).map(r => [r.id, r]));
}

// One side of a balance test, as a numeric series.
//
//   { variableId, element? }  one variable (or one of its elements)
//   { sumOf: variableId }     every element of a subscripted variable, summed
//   { value: number }         a constant
//
// Returns { values, label } or { status } — never a partly computed series.
function specSeries(model, result, spec) {
  if (!spec) return { status: 'no-spec' };
  if (typeof spec.value === 'number' && Number.isFinite(spec.value)) {
    const length = result?.timeAxis?.length || 0;
    return { values: Array.from({ length }, () => spec.value), label: String(spec.value) };
  }
  if (spec.sumOf) {
    const v = findVariable(model, spec.sumOf);
    if (!v) return { status: 'missing-variable' };
    const subs = getSubscripts(v);
    if (subs.length === 0) return { status: 'not-subscripted' };
    const elements = elementsOfSubscripts(subs, rangeMap(model));
    if (elements.length === 0) return { status: 'no-elements' };
    const series = result?.timeSeries?.[v.id];
    if (!series || series.length === 0) return { status: 'missing' };
    const values = series.map(row => {
      if (!row || typeof row !== 'object') return NaN;
      let sum = 0;
      for (const element of elements) {
        const value = row[element];
        if (typeof value !== 'number' || !Number.isFinite(value)) return NaN;
        sum += value;
      }
      return sum;
    });
    return { values, label: `SUM(${v.name})` };
  }
  if (spec.variableId) {
    const v = findVariable(model, spec.variableId);
    if (!v) return { status: 'missing-variable' };
    const series = result?.timeSeries?.[v.id];
    if (!series || series.length === 0) return { status: 'missing' };
    const subs = getSubscripts(v);
    if (subs.length > 0) {
      if (!spec.element) return { status: 'needs-element' };
      const elements = elementsOfSubscripts(subs, rangeMap(model));
      if (!elements.includes(spec.element)) return { status: 'missing-element' };
      return {
        values: series.map(row => (row && typeof row === 'object' ? row[spec.element] : NaN)),
        label: elementVariableName(v.name, spec.element),
      };
    }
    if (series.some(row => row !== null && typeof row === 'object')) return { status: 'subscripted' };
    return { values: series, label: v.name };
  }
  return { status: 'no-spec' };
}

function toleranceFor(test, left, right) {
  const raw = Number(test?.tolerance);
  if (!Number.isFinite(raw)) return 0;
  if (test?.toleranceMode === 'absolute') return Math.abs(raw);
  const reference = Math.max(Math.abs(left), Math.abs(right), 1e-12);
  return Math.abs(raw) / 100 * reference;
}

function baseOutcome(test) {
  return {
    id: test.id,
    label: test.label || '',
    kind: test.kind,
    metric: test.kind === 'stock_balance' ? 'stock balance' : (test.at === 'end' ? 'balance at end' : 'balance every step'),
    expected: 0,
    tolerance: test.tolerance,
    toleranceMode: test.toleranceMode === 'absolute' ? 'absolute' : 'percent',
    actual: null,
    passed: false,
    evaluated: false,
    deviation: null,
    deviationPct: null,
    time: null,
    reason: null,
  };
}

export function checkBalanceTest(model, result, test) {
  const left = specSeries(model, result, test.left);
  const right = specSeries(model, result, test.right);
  const base = {
    ...baseOutcome(test),
    leftLabel: left.label || null,
    rightLabel: right.label || null,
    label: test.label || `${left.label || 'left'} = ${right.label || 'right'}`,
  };
  const problem = left.status || right.status;
  if (problem) return { ...base, reason: problem };

  const n = Math.min(left.values.length, right.values.length);
  if (n === 0) return { ...base, reason: 'missing' };

  const indexes = test.at === 'end' ? [n - 1] : Array.from({ length: n }, (_, i) => i);
  let worst = { gap: 0, left: 0, right: 0, time: result?.timeAxis?.[0] ?? 0 };
  let worstAbs = -1;
  for (const i of indexes) {
    const l = left.values[i];
    const r = right.values[i];
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      return { ...base, evaluated: true, passed: false, reason: 'non-finite', time: result?.timeAxis?.[i] ?? i };
    }
    const gap = l - r;
    if (Math.abs(gap) > worstAbs) {
      worstAbs = Math.abs(gap);
      worst = { gap, left: l, right: r, time: result?.timeAxis?.[i] ?? i };
    }
  }

  const tolerance = toleranceFor(test, worst.left, worst.right);
  const reference = Math.max(Math.abs(worst.left), Math.abs(worst.right));
  const passed = worstAbs <= tolerance + 1e-9;
  return {
    ...base,
    evaluated: true,
    passed,
    actual: worst.gap,
    deviation: worst.gap,
    deviationPct: reference > 0 ? (worst.gap / reference) * 100 : null,
    toleranceValue: tolerance,
    time: worst.time,
    leftValue: worst.left,
    rightValue: worst.right,
    reason: passed ? null : 'balance',
  };
}

// The engine integrates every stock from its flows. A clamp is the one
// place that balance is broken, and the run already carries a warning for
// it; this turns that warning into a verdict for the named stock (or any
// element of it).
export function checkStockBalanceTest(model, result, test) {
  const v = findVariable(model, test.variableId);
  const base = baseOutcome(test);
  if (!v) return { ...base, reason: 'missing-variable' };

  const subs = getSubscripts(v);
  const label = elementVariableName(v.name, test.element || null);
  if (subs.length > 0 && test.element) {
    const elements = elementsOfSubscripts(subs, rangeMap(model));
    if (!elements.includes(test.element)) return { ...base, label, reason: 'missing-element' };
  }

  const needle = subs.length > 0 && !test.element ? `Stock '${v.name}[` : `Stock '${label}'`;
  const warning = (result?.warnings || []).find(w =>
    w.startsWith(needle) && /clamped at zero|outflows were limited/.test(w));

  return {
    ...base,
    label: test.label || `${label} flows balance`,
    evaluated: true,
    passed: !warning,
    actual: warning ? null : 0,
    deviation: warning ? null : 0,
    warning: warning || null,
    reason: warning ? 'clamp' : null,
  };
}
