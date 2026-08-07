import { describe, test, expect } from 'vitest';
import { parseEquation, evaluateEquation } from '../../src/engine/equations.js';

// ── Composability sweep ─────────────────────────────────────────────────────
//
// Generic regression guard for the class of bug behind the reported
// "predator_efficiency * DELAY1(...)" NaN: nobody had to specifically think
// of "what if someone nests a DELAY1 call inside a multiplication" — this
// sweep nests every built-in function's call inside every other function's
// argument list, and inside plain arithmetic, and asserts the composed
// equation always evaluates to a finite number (or throws a real Error) —
// never silently resolves to NaN/Infinity or leaks an internal object into
// arithmetic. It would have caught the original bug without anyone needing
// to guess which specific function/composition was broken.
//
// LOOKUP is intentionally excluded — its first argument is special syntax (a
// bare table-function name, not a general expression), so it doesn't fit
// this generic "nest anything anywhere" shape.

// Domain-safe argument values for each function — chosen so a *legitimate*
// math-domain result (SQRT of a negative, LN of zero, etc.) never shows up
// as a false-positive failure; only a genuine composability bug should.
const PLAIN_FN_ARGS = {
  MAX: [2, 5], MIN: [2, 5], ABS: [3.7], IF_THEN_ELSE: [1, 10, 20],
  STEP: [5, 2], RAMP: [2, 0, 10], PULSE: [5, 0, 10],
  NORMAL: [5, 1], UNIFORM: [1, 10],
  SQRT: [4], EXP: [1], LN: [4], LOG: [4], SIN: [2], COS: [2], TAN: [2],
  MODULO: [7, 3], ROUND: [3.7], INTEGER: [3.7],
  XIDZ: [4, 2, 0], ZIDZ: [4, 2], PULSE_TRAIN: [5, 0, 2, 10],
};
const DELAY_FN_ARGS = {
  DELAY1: [4, 3], DELAY3: [4, 3], SMOOTH: [4, 3], DELAY_FIXED: [4, 3, 4], SMOOTH3: [4, 3],
};
const INITIAL_FN_ARGS = { INITIAL: [4] };

const ALL_FN_ARGS = { ...PLAIN_FN_ARGS, ...DELAY_FN_ARGS, ...INITIAL_FN_ARGS };
const ALL_FN_NAMES = Object.keys(ALL_FN_ARGS);

// SQRT/LN/LOG require a positive argument — when one of these is the OUTER
// function in the nesting sweep, the substituted inner value is wrapped in
// ABS(...) + 1 first, so composability is still exercised (the inner call
// still has to resolve to a number that ABS/+ can operate on) without
// tripping a legitimate "negative input" domain result.
const DOMAIN_POSITIVE_ONLY = new Set(['SQRT', 'LN', 'LOG']);

function callText(name, args) {
  return `${name}(${args.join(', ')})`;
}

// Fixed numeric stand-ins for delay/INITIAL resolution — this sweep tests
// composability (does the resolved value plumb through correctly, never
// leaking the internal sentinel?), not delay/INITIAL's own math, which is
// covered separately by delays.test.js and the INITIAL()-specific tests in
// integrator.test.js.
const stubResolvers = { resolveDelay: () => 11, resolveInitial: () => 13 };

function evaluate(equationText) {
  const r = parseEquation(equationText, new Set());
  if (!r.ok) throw new Error(`parse failed for '${equationText}': ${r.error}`);
  return evaluateEquation(r.ast, { TIME: 5 }, null, stubResolvers);
}

describe('Equation composability sweep', () => {
  test('every built-in call composed with arithmetic (2 * FN(...), FN(...) + 3) evaluates to a finite number', () => {
    const failures = [];
    for (const name of ALL_FN_NAMES) {
      const call = callText(name, ALL_FN_ARGS[name]);
      for (const wrapped of [`2 * ${call}`, `${call} + 3`]) {
        try {
          const v = evaluate(wrapped);
          if (!Number.isFinite(v)) failures.push(`${wrapped} → ${v} (not finite)`);
        } catch (e) {
          failures.push(`${wrapped} → threw: ${e.message}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test('every built-in nested as the first argument of every other built-in evaluates to a finite number', () => {
    const failures = [];
    for (const outer of ALL_FN_NAMES) {
      for (const inner of ALL_FN_NAMES) {
        const innerCall = callText(inner, ALL_FN_ARGS[inner]);
        const arg0 = DOMAIN_POSITIVE_ONLY.has(outer) ? `ABS(${innerCall}) + 1` : innerCall;
        const outerArgs = [arg0, ...ALL_FN_ARGS[outer].slice(1).map(String)];
        const nested = callText(outer, outerArgs);
        try {
          const v = evaluate(nested);
          if (!Number.isFinite(v)) failures.push(`${nested} → ${v} (not finite)`);
        } catch (e) {
          failures.push(`${nested} → threw: ${e.message}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
