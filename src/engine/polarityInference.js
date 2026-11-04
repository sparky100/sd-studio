import { parseEquation } from './equations.js';
import { valueBounds, boundsSign, unionBounds } from './polarityDomains.js';

// 4B (FN-16 + CR-12, ADR-034): conservative symbolic sign inference for
// causal-link polarity — the engine-side half of "derive polarity from the
// equation instead of trusting a manually-set (or synced-as-always-'+')
// badge". Pure — no React/DOM/Supabase, works on the same AST shape
// equations.js's parser already produces.
//
// Signs describe monotonic direction (possibly flat at clamps or zero factors),
// not guaranteed nonzero influence. Unknown stays explicit throughout the UI.
// Numeric context entries are constants; __bounds contains proven value domains.

function valueSign(node, constantValues) {
  return boundsSign(valueBounds(node, constantValues));
}

function flip(sign) {
  return sign === '+' ? '-' : sign === '-' ? '+' : sign;
}

function combineMultiplicative(a, b) {
  if (a === 'zero' || b === 'zero') return 'zero';
  if (a === 'unknown' || b === 'unknown') return 'unknown';
  return a === b ? '+' : '-';
}

// Add partial effects only when they agree. Opposing effects may cancel or
// change sign; repeated occurrence alone is not evidence of ambiguity.
function combineAdditive(a, b) {
  if (a === 'zero') return b;
  if (b === 'zero') return a;
  return a === b ? a : 'unknown';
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
        if (left.present && right.present) return { present: true, sign: combineAdditive(left.sign, node.op === '-' ? flip(right.sign) : right.sign) };
        if (left.present) return { present: true, sign: left.sign };
        if (right.present) return { present: true, sign: node.op === '-' ? flip(right.sign) : right.sign };
        return { present: false };
      }

      if (node.op === '*') {
        if (left.present && right.present) return { present: true, sign: combineAdditive(
          combineMultiplicative(left.sign, valueSign(node.right, constantValues)),
          combineMultiplicative(right.sign, valueSign(node.left, constantValues)),
        ) };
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
      if (['SUM', 'MEAN', 'VMIN', 'VMAX', 'EXP'].includes(fn)) {
        return { present: true, sign: relevant.map(a => a.sign).reduce(combineAdditive) };
      }
      if (fn === 'XIDZ' || fn === 'ZIDZ') {
        const denominator = valueBounds(node.args[1], constantValues);
        const awayFromZero = denominator[0] > 0 || denominator[1] < 0;
        // With a nonzero denominator the fallback is unreachable. With a
        // possibly-zero denominator, numerator-only effects are still
        // monotonic when the fallback does not depend on the source.
        if (awayFromZero || (!args[1]?.present && !args[2]?.present
            && (denominator[0] >= 0 || denominator[1] <= 0))) {
          return derivativeSign({ type: 'BinOp', op: '/', left: node.args[0], right: node.args[1] }, refName, constantValues);
        }
      }
      if (fn === 'LOOKUP') {
        // LOOKUP(table, x): the curve's shape signs x's effect.
        const table = constantValues.__tables?.[node.args[0]?.name];
        const shape = tableMonotonicity(table);
        if (args[1]?.present && args.every((a, i) => i === 1 || !a.present) && shape !== 'unknown') {
          return { present: true, sign: shape === '+' ? args[1].sign : flip(args[1].sign) };
        }
        return { present: true, sign: 'unknown' };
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
  return result.present && result.sign !== 'zero' ? result.sign : 'unknown';
}

// '+' when every curve of a table function (its default and any per-element
// override) is non-decreasing and one rises, '-' when every one is
// non-increasing and one falls, else 'unknown' (flat, a peak or trough, or
// curves that disagree). Linear extrapolation continues the end segments,
// so it keeps the shape.
export function tableMonotonicity(table) {
  if (!table) return 'unknown';
  const curves = [table.xyData, ...Object.values(table.exceptTables || {})];
  let up = false, down = false;
  for (const points of curves) {
    if (!Array.isArray(points) || !points.length) return 'unknown';
    for (let i = 1; i < points.length; i++) {
      const dy = Number(points[i]?.y) - Number(points[i - 1]?.y);
      if (!Number.isFinite(dy)) return 'unknown';
      if (dy > 0) up = true;
      if (dy < 0) down = true;
    }
  }
  return up && !down ? '+' : down && !up ? '-' : 'unknown';
}

// Legacy scalar-only convenience. Model-aware callers use modelPolarityContext
// to include array constants and domains proved from equations, never samples.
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
  context.__bounds = {};
  context.__elements = {};
  for (const c of model.constants || []) {
    if (typeof c.value === 'number' && Number.isFinite(c.value)) context.__bounds[c.name] = [c.value, c.value];
    else if (c.value && typeof c.value === 'object' && !Array.isArray(c.value)) {
      const values = Object.entries(c.value);
      if (values.length && values.every(([, v]) => typeof v === 'number' && Number.isFinite(v))) {
        context.__elements[c.name] = Object.fromEntries(values.map(([key, v]) => [key, [v, v]]));
        context.__bounds[c.name] = unionBounds(Object.values(context.__elements[c.name]));
      }
    }
  }
  // Clamped linear/discrete lookups stay within their authored y range.
  // Linear extrapolation can leave that range, so supplies no such proof.
  for (const table of model.tableFunctions || []) {
    const variants = [table.xyData, ...Object.values(table.exceptTables || {})];
    const clamped = table.extrapolation !== 'linear' || table.interpolation === 'discrete';
    if (!clamped || variants.some(points => !Array.isArray(points) || !points.length || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y)))) continue;
    context.__bounds[table.name] = unionBounds(variants.map(points => [Math.min(...points.map(p => p.y)), Math.max(...points.map(p => p.y))]));
  }
  context.__tables = Object.fromEntries((model.tableFunctions || []).map(t => [t.name, t]));
  for (const stock of model.stocks || []) if (stock.nonNegative) context.__bounds[stock.name] = [0, Infinity];
  const variables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const names = new Set(variables.map(v => v.name));
  for (const tf of model.tableFunctions || []) names.add(tf.name);
  const pending = [...(model.auxiliaries || []), ...(model.flows || [])].map(v => ({
    name: v.name,
    parsed: [v.equation, ...Object.values(v.exceptEquations || {})].map(eq => parseEquation(eq, names)),
  }));
  for (let pass = 0; pass < pending.length; pass++) {
    let changed = false;
    for (const v of pending) {
      if (context.__bounds[v.name] || v.parsed.some(p => !p.ok)) continue;
      const bounds = unionBounds(v.parsed.map(p => valueBounds(p.ast, context)));
      // Store a proof once. Later passes may discover tighter bounds, but
      // never need to iterate numeric recurrences around feedback cycles.
      if (bounds[0] !== -Infinity || bounds[1] !== Infinity) { context.__bounds[v.name] = bounds; changed = true; }
    }
    if (!changed) break;
  }
  return context;
}
