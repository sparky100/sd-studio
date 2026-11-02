import { describe, test, expect } from 'vitest';
import { parseEquation } from '../../src/engine/equations.js';
import { inferPolarity, constantValuesByName } from '../../src/engine/polarityInference.js';

// 4B (FN-16 + CR-12, ADR-034): conservative symbolic sign inference.

const ALL = new Set(['x', 'a', 'y', 'z', 'price', 'discount', 'TIME', 'DATE']);
function ast(eqn) {
  const r = parseEquation(eqn, ALL);
  if (!r.ok) throw new Error(`fixture equation failed to parse: ${eqn} — ${r.error}`);
  return r.ast;
}
function infer(eqn, ref = 'x', constants = {}) {
  return inferPolarity(ast(eqn), ref, constants);
}

describe('inferPolarity — additive combination', () => {
  test('a bare reference is +', () => expect(infer('x')).toBe('+'));
  test('negation flips to -', () => expect(infer('-x')).toBe('-'));
  test('ref added to an unrelated term is +', () => expect(infer('a + x')).toBe('+'));
  test('ref subtracted (as the right operand) is -', () => expect(infer('a - x')).toBe('-'));
  test('ref as the left operand of a subtraction is +', () => expect(infer('x - a')).toBe('+'));
  test('repeated additive effects agree, while opposing effects remain unknown', () => {
    expect(infer('x + x')).toBe('+');
    expect(infer('x - x')).toBe('unknown');
  });
  test('ref not referenced at all is unknown, not a false +/-', () => expect(infer('a + y')).toBe('unknown'));
});

describe('inferPolarity — multiplicative combination (product/divisor rule)', () => {
  test('multiplied by a positive literal stays +', () => expect(infer('2 * x')).toBe('+'));
  test('multiplied by a negative literal flips to -', () => expect(infer('-2 * x')).toBe('-'));
  test('multiplied by an unresolvable factor (a non-constant variable) is unknown', () => expect(infer('a * x')).toBe('unknown'));
  test('multiplied by a known NEGATIVE constant flips to -', () => expect(infer('price * x', 'x', constantValuesByName([{ name: 'price', value: -5 }]))).toBe('-'));
  test('multiplied by a known POSITIVE constant stays +', () => expect(infer('price * x', 'x', constantValuesByName([{ name: 'price', value: 5 }]))).toBe('+'));
  test('ref multiplied by itself is unknown (nonlinear)', () => expect(infer('x * x')).toBe('unknown'));
  test('divided by a positive literal stays +', () => expect(infer('x / 2')).toBe('+'));
  test('divided by a negative literal flips to -', () => expect(infer('x / -2')).toBe('-'));
  // ref IN THE DIVISOR flips — d/dx(10/x) = -10/x^2 < 0 for x>0.
  test('ref in the divisor of a positive numerator is - (increasing the divisor shrinks the quotient)', () => expect(infer('10 / x')).toBe('-'));
  // d/dx(-10/x) = 10/x^2 > 0 for x>0 — negative numerator flips it back to +.
  test('ref in the divisor of a NEGATIVE numerator is + (double flip)', () => expect(infer('-10 / x')).toBe('+'));
  test('ref in both numerator and denominator is unknown', () => expect(infer('x / x')).toBe('unknown'));
});

describe('inferPolarity — nonlinear / unattempted constructs are unknown, never a guess', () => {
  test('MIN preserves monotonic direction through a clamp', () => expect(infer('MIN(x, 5)')).toBe('+'));
  test('a function call not referencing the target reports unknown (not present, wrapper default)', () => expect(infer('MIN(a, 5)')).toBe('unknown'));
  test('exponentiation is unknown', () => expect(infer('x^2')).toBe('unknown'));
  test('a comparison is unknown', () => expect(infer('x > 5')).toBe('unknown'));
});

describe('inferPolarity — realistic multi-term equations', () => {
  test('a longer additive chain still finds the single term containing the ref', () => expect(infer('a + y - x + z')).toBe('-'));
  test('nested arithmetic: -(2 * x) is -', () => expect(infer('-(2 * x)')).toBe('-'));
  test('a constant-scaled difference: price * (a - x) resolves via the "-" branch then the "*" branch', () => {
    // a - x with x as the right operand of '-' -> '-' for the inner term;
    // then * by a positive constant keeps that sign.
    expect(infer('price * (a - x)', 'x', constantValuesByName([{ name: 'price', value: 5 }]))).toBe('-');
  });
});

describe('constantValuesByName', () => {
  test('collects only numeric-valued constants', () => {
    const map = constantValuesByName([
      { name: 'price', value: 10 },
      { name: 'flag', value: 'not a number' },
      { name: 'nothing' },
    ]);
    expect(map).toEqual({ price: 10 });
  });

  test('handles an empty/undefined list', () => {
    expect(constantValuesByName([])).toEqual({});
    expect(constantValuesByName(undefined)).toEqual({});
  });
});
