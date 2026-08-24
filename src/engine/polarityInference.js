// 4B (FN-16 + CR-12, ADR-034): conservative symbolic sign inference for
// causal-link polarity — the engine-side half of "derive polarity from the
// equation instead of trusting a manually-set (or synced-as-always-'+')
// badge". Pure — no React/DOM/Supabase, works on the same AST shape
// equations.js's parser already produces.
//
// inferPolarity(ast, refName, constantValues) → '+' | '-' | 'unknown'
//
// Answers: what is the sign of ∂(ast)/∂(refName) — does increasing the
// named variable push this equation's value up or down? 'unknown' is a
// FIRST-CLASS answer, not a failure mode: this never guesses. Two things
// keep the rule set small and honest:
//
//  - Additive combination (+/-) only propagates a determinate sign when
//    refName appears in exactly ONE side — appearing in both sides could
//    cancel (e.g. `a - a`), so that's 'unknown' rather than a guess.
//  - Multiplicative combination (*, /) needs to know whether the OTHER
//    (non-refName) factor is itself positive or negative — that's a
//    different question (the VALUE's sign, not a derivative), answered by
//    valueSign() below, and only for the two cases the review names as
//    trustworthy without a full evaluator: a numeric literal, or a
//    constant whose value the caller passes in (from model.constants —
//    stocks/flows/auxiliaries vary at runtime and can't be sign-checked
//    this way, so callers must never pass those in `constantValues`).
//
// Anything else — MIN/MAX/table functions/IF_THEN_ELSE/any other Call,
// exponentiation, comparisons, AND/OR/NOT, refName appearing on both sides
// of an additive combination, or a multiplicative combination whose other
// factor's sign isn't determinate — is 'unknown'. That set is deliberately
// wide: a wrong '+'/'-' is worse than an honest "can't tell".

function valueSign(node, constantValues) {
  if (!node) return 'unknown';
  switch (node.type) {
    case 'Num':
      return node.value > 0 ? '+' : node.value < 0 ? '-' : 'unknown'; // 0 is a degenerate factor, not a sign — never guess
    case 'Var': {
      const v = constantValues[node.name];
      if (typeof v !== 'number' || !Number.isFinite(v)) return 'unknown';
      return v > 0 ? '+' : v < 0 ? '-' : 'unknown';
    }
    case 'Unary':
      if (node.op !== '-') return 'unknown';
      return flip(valueSign(node.operand, constantValues));
    case 'BinOp': {
      if (node.op === '*' || node.op === '/') {
        return combineMultiplicative(valueSign(node.left, constantValues), valueSign(node.right, constantValues));
      }
      return 'unknown'; // +/-/^/comparisons: magnitude-dependent or nonlinear, not attempted
    }
    default:
      return 'unknown';
  }
}

function flip(sign) {
  return sign === '+' ? '-' : sign === '-' ? '+' : 'unknown';
}

function combineMultiplicative(a, b) {
  if (a === 'unknown' || b === 'unknown') return 'unknown';
  return a === b ? '+' : '-';
}

// { present, sign } — present is whether refName appears anywhere in this
// subtree; sign is only meaningful when present is true.
function derivativeSign(node, refName, constantValues) {
  if (!node) return { present: false };
  switch (node.type) {
    case 'Var':
    case 'IndexedVar':
      return node.name === refName ? { present: true, sign: '+' } : { present: false };

    case 'Num':
      return { present: false };

    case 'Unary': {
      // equations.js's parser only ever produces op '-' here (negation) —
      // flip is always correct.
      const inner = derivativeSign(node.operand, refName, constantValues);
      return inner.present ? { present: true, sign: flip(inner.sign) } : { present: false };
    }

    case 'Not': {
      const inner = derivativeSign(node.operand, refName, constantValues);
      return inner.present ? { present: true, sign: 'unknown' } : { present: false };
    }

    case 'BinOp': {
      const left = derivativeSign(node.left, refName, constantValues);
      const right = derivativeSign(node.right, refName, constantValues);

      if (node.op === '+' || node.op === '-') {
        if (left.present && right.present) return { present: true, sign: 'unknown' }; // could cancel — never guess
        if (left.present) return { present: true, sign: left.sign };
        if (right.present) return { present: true, sign: node.op === '-' ? flip(right.sign) : right.sign };
        return { present: false };
      }

      if (node.op === '*') {
        if (left.present && right.present) return { present: true, sign: 'unknown' }; // ref on both sides — nonlinear (e.g. ref*ref)
        if (left.present) {
          const other = valueSign(node.right, constantValues);
          return { present: true, sign: combineMultiplicative(left.sign, other) };
        }
        if (right.present) {
          const other = valueSign(node.left, constantValues);
          return { present: true, sign: combineMultiplicative(right.sign, other) };
        }
        return { present: false };
      }

      if (node.op === '/') {
        if (left.present && right.present) return { present: true, sign: 'unknown' }; // ref in both numerator and denominator
        if (left.present) {
          // ref in the numerator — same combination rule as multiplication
          // (dividing by a positive constant doesn't flip; by a negative one does).
          const denomSign = valueSign(node.right, constantValues);
          return { present: true, sign: combineMultiplicative(left.sign, denomSign) };
        }
        if (right.present) {
          // ref in the DIVISOR flips: increasing a positive divisor shrinks
          // the quotient. numSign scales that flip the same way a negative
          // numerator would.
          const numSign = valueSign(node.left, constantValues);
          return { present: true, sign: combineMultiplicative(flip(right.sign), numSign) };
        }
        return { present: false };
      }

      // ^ and comparisons: nonlinear or magnitude-dependent — 'unknown' if
      // refName is present anywhere, never attempted.
      if (left.present || right.present) return { present: true, sign: 'unknown' };
      return { present: false };
    }

    case 'Call': {
      // MIN/MAX/table functions/IF_THEN_ELSE/aggregations/delays/anything
      // else — the review's own "nonlinear, don't guess" catch-all. Still
      // reports `present` accurately (a bare-substring-free AST walk) so a
      // caller distinguishes "not referenced" from "referenced, sign unknown".
      const present = (node.args || []).some(arg => derivativeSign(arg, refName, constantValues).present);
      return present ? { present: true, sign: 'unknown' } : { present: false };
    }

    default:
      return { present: false };
  }
}

export function inferPolarity(ast, refName, constantValues = {}) {
  const result = derivativeSign(ast, refName, constantValues);
  return result.present ? result.sign : 'unknown';
}

// Convenience for callers that already have a model's constants array
// (equationCausalLinks.js, validator.js) — builds the name->value map
// inferPolarity's multiplicative-factor rule needs. Deliberately excludes
// every non-constant kind: a stock/flow/auxiliary's value varies over the
// run, so its sign can't be treated as a known multiplicative factor
// without actually simulating.
export function constantValuesByName(constants) {
  const out = {};
  for (const c of constants || []) {
    if (typeof c.value === 'number' && Number.isFinite(c.value)) out[c.name] = c.value;
  }
  return out;
}
