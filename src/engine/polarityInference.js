import { parseEquation } from './equations.js';

// 4B (FN-16 + CR-12, ADR-034): conservative symbolic sign inference for
// causal-link polarity — the engine-side half of "derive polarity from the
// equation instead of trusting a manually-set (or synced-as-always-'+')
// badge". Pure — no React/DOM/Supabase, works on the same AST shape
// equations.js's parser already produces.
//
// Signs describe monotonic direction (possibly flat at clamps or zero factors),
// not guaranteed nonzero influence. Unknown stays explicit throughout the UI.
// Numeric context entries are constants; __signs contains proven value domains.

function valueSign(node, constantValues) {
  if (!node) return 'unknown';
  switch (node.type) {
    case 'Num':
      return node.value > 0 ? '+' : node.value < 0 ? '-' : 'unknown'; // 0 is a degenerate factor, not a sign — never guess
    case 'Var': {
      if (constantValues.__signs?.[node.name]) return constantValues.__signs[node.name];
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
      if (node.op === '+') {
        const a = valueSign(node.left, constantValues), b = valueSign(node.right, constantValues);
        return a === b ? a : 'unknown';
      }
      return 'unknown';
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
      const args = (node.args || []).map(arg => derivativeSign(arg, refName, constantValues));
      const relevant = args.filter(arg => arg.present);
      if (!relevant.length) return { present: false };
      const fn = node.name.toUpperCase();
      if (fn === 'MIN' || fn === 'MAX') {
        const sign = relevant[0].sign;
        return { present: true, sign: relevant.every(a => a.sign === sign) ? sign : 'unknown' };
      }
      if (['DELAY1', 'DELAY3', 'DELAY_FIXED', 'SMOOTH', 'SMOOTH3', 'SMOOTHI', 'SMOOTH3I'].includes(fn)
          && args[0]?.present && args.slice(1).every(a => !a.present)) {
        return { present: true, sign: args[0].sign };
      }
      return { present: true, sign: 'unknown' };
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

// Fixed-point domain proof: no stock initial values or observed run values are
// used to establish signs. Non-negative stocks may be zero; direction is weak.
export function modelPolarityContext(model) {
  const context = constantValuesByName(model.constants);
  context.__signs = {};
  for (const stock of model.stocks || []) if (stock.nonNegative) context.__signs[stock.name] = '+';
  const variables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const names = new Set(variables.map(v => v.name));
  for (const tf of model.tableFunctions || []) names.add(tf.name);
  const pending = [...(model.auxiliaries || []), ...(model.flows || [])];
  for (let pass = 0; pass < pending.length; pass++) {
    let changed = false;
    for (const v of pending) {
      if (context.__signs[v.name] || !v.equation) continue;
      const parsed = parseEquation(v.equation, names);
      const sign = parsed.ok ? valueSign(parsed.ast, context) : 'unknown';
      if (sign !== 'unknown') { context.__signs[v.name] = sign; changed = true; }
    }
    if (!changed) break;
  }
  return context;
}
