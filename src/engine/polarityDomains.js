// Conservative value bounds for polarity proofs, never sampled runtime values.
// Unknown operations widen to the whole real line. Bounds cover every element
// and override; a scalar initial stock value is not a runtime bound.
export const UNBOUNDED = [-Infinity, Infinity];
export const unionBounds = ranges => [Math.min(...ranges.map(r => r[0])), Math.max(...ranges.map(r => r[1]))];

function multiply(a, b) {
  // 0 * infinity is a bound of zero, not a numerical evaluation.
  const product = (x, y) => x === 0 || y === 0 ? 0 : x * y;
  const ends = [product(a[0], b[0]), product(a[0], b[1]), product(a[1], b[0]), product(a[1], b[1])];
  return [Math.min(...ends), Math.max(...ends)];
}

export function valueBounds(node, context) {
  if (!node) return UNBOUNDED;
  switch (node.type) {
    case 'Num': return [node.value, node.value];
    case 'Var':
    case 'IndexedVar': {
      const element = node.type === 'IndexedVar' ? context.__elements?.[node.name]?.[node.indices.join('|')] : null;
      if (element) return element;
      if (context.__bounds?.[node.name]) return context.__bounds[node.name];
      if (typeof context[node.name] === 'number' && Number.isFinite(context[node.name])) return [context[node.name], context[node.name]];
      const sign = context.__signs?.[node.name];
      return sign === '+' ? [0, Infinity] : sign === '-' ? [-Infinity, 0] : UNBOUNDED;
    }
    case 'Unary': {
      const a = valueBounds(node.operand, context);
      return node.op === '-' ? [-a[1], -a[0]] : UNBOUNDED;
    }
    case 'BinOp': {
      const a = valueBounds(node.left, context), b = valueBounds(node.right, context);
      if (node.op === '+') return [a[0] + b[0], a[1] + b[1]];
      if (node.op === '-') return [a[0] - b[1], a[1] - b[0]];
      if (node.op === '*') return multiply(a, b);
      if (node.op === '/' && (b[0] > 0 || b[1] < 0)) return multiply(a, [1 / b[1], 1 / b[0]]);
      return UNBOUNDED;
    }
    case 'Call': {
      const args = node.args.map(a => valueBounds(a, context));
      const fn = node.name.toUpperCase(), a = args[0];
      if (!a) return UNBOUNDED;
      if (fn === 'MIN') return [Math.min(...args.map(r => r[0])), Math.min(...args.map(r => r[1]))];
      if (fn === 'MAX') return [Math.max(...args.map(r => r[0])), Math.max(...args.map(r => r[1]))];
      if (fn === 'EXP') return [Math.exp(a[0]), Math.exp(a[1])];
      // A clamped table's bounds are on its name (see modelPolarityContext), so a
      // LOOKUP stays inside the curve's authored y range.
      if (fn === 'LOOKUP') return a;
      if (['MEAN', 'VMIN', 'VMAX'].includes(fn)) return a;
      if (fn === 'SUM') {
        // The reduction size is not encoded here. Keep only its sign.
        return [a[0] >= 0 ? 0 : -Infinity, a[1] <= 0 ? 0 : Infinity];
      }
      if (fn === 'XIDZ' || fn === 'ZIDZ') {
        const b = args[1], fallback = fn === 'ZIDZ' ? [0, 0] : args[2];
        if (!b || !fallback) return UNBOUNDED;
        if (b[0] > 0 || b[1] < 0) return multiply(a, [1 / b[1], 1 / b[0]]);
        if (b[0] === 0 && b[1] === 0) return fallback;
        // A zero guard makes the value bounded in sign even when its
        // derivative across the guard cannot be assigned a direction.
        if (b[0] >= 0 && a[0] >= 0 && fallback[0] >= 0) return [0, Infinity];
        if (b[0] >= 0 && a[1] <= 0 && fallback[1] <= 0) return [-Infinity, 0];
      }
      return UNBOUNDED;
    }
    default: return UNBOUNDED;
  }
}

export function boundsSign(bounds) {
  if (bounds[0] === 0 && bounds[1] === 0) return 'zero';
  return bounds[0] >= 0 ? '+' : bounds[1] <= 0 ? '-' : 'unknown';
}
