// Symbolic units-consistency checking — NOT unit conversion.
// See docs/decisions/ADR-005-units-checking.md.
//
// parseUnitString(str) parses a free-text `units` field (e.g. "people/month",
// "1/(animals*time)") into a symbol→exponent map, or UNKNOWN if blank/
// unparseable — never throws.
//
// inferUnits(ast, unitScope) is a SECOND semantic pass over the exact same
// AST produced by equations.js's parseEquation() — one equation parser, one
// grammar; this only reads that AST, it doesn't add a second equation
// grammar. It flags operands with different units combined via +/- or a
// matching-arg function (MAX/MIN/IF_THEN_ELSE/NORMAL/UNIFORM).

export const UNKNOWN = null;

// ── 3H (FN-10): unit synonyms ────────────────────────────────────────────────
// Applied at parse time (see parseUnitFactor), so every comparison
// downstream — unitsEqual, inferUnits, the flow/stock/time check — sees one
// canonical symbol per concept. Case is folded (People ≡ people), a curated
// plural/singular table collapses the common time and quantity spellings,
// and the dimensionless conventions (dmnl, dimensionless, fraction,
// unitless, "1") all mean "no unit symbol at all". Deliberately a curated
// table, not a naive trailing-s strip — 'gas' is not the plural of 'ga'.
const UNIT_SYNONYMS = {
  person: 'people', persons: 'people',
  years: 'year', quarters: 'quarter', months: 'month', weeks: 'week',
  days: 'day', hours: 'hour', minutes: 'minute', seconds: 'second',
  items: 'item', units: 'unit', orders: 'order', widgets: 'widget',
  dollars: 'dollar', usd: 'dollar', euros: 'euro', pounds: 'pound',
  dmnl: '', dimensionless: '', fraction: '', unitless: '',
};

export function canonicalUnitSymbol(sym) {
  const k = String(sym).toLowerCase();
  return UNIT_SYNONYMS[k] !== undefined ? UNIT_SYNONYMS[k] : k;
}

// The model's time unit as a canonical unit symbol, or null when it has no
// unit meaning ('unitless', blank, unknown). Used by the validator's
// flow-vs-stock/time check (3H) — the single most valuable SD units
// invariant: each flow's units must equal its stock's units per time unit.
export function canonicalTimeSymbol(timeUnitStr) {
  if (!timeUnitStr) return null;
  const c = canonicalUnitSymbol(String(timeUnitStr).trim());
  return c === '' ? null : c;
}

// ── Unit-string mini-grammar: IDENT (('*'|'/') IDENT ('^' NUMBER)?)* ────────
function tokeniseUnit(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (' \t'.includes(c)) { i++; continue; }
    if ((c >= '0' && c <= '9') || c === '.') {
      let s = '';
      while (i < src.length && ((src[i] >= '0' && src[i] <= '9') || src[i] === '.')) s += src[i++];
      tokens.push({ type: 'NUM', value: parseFloat(s) });
      continue;
    }
    if (/[A-Za-z_%]/.test(c)) {
      let s = '';
      while (i < src.length && /[A-Za-z0-9_%]/.test(src[i])) s += src[i++];
      tokens.push({ type: 'IDENT', value: s });
      continue;
    }
    if ('*/^()'.includes(c)) { tokens.push({ type: c, value: c }); i++; continue; }
    throw new Error(`Unexpected character '${c}' in units`);
  }
  tokens.push({ type: 'EOF' });
  return tokens;
}

function combine(a, b, sign) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] || 0) + sign * v;
  for (const k of Object.keys(out)) if (out[k] === 0) delete out[k];
  return out;
}

function parseUnitTokens(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseUnitExpr() {
    let left = parseUnitFactor();
    while (peek().type === '*' || peek().type === '/') {
      const op = next().type;
      const right = parseUnitFactor();
      left = combine(left, right, op === '*' ? 1 : -1);
    }
    return left;
  }

  function parseUnitFactor() {
    let base;
    if (peek().type === '(') {
      next();
      base = parseUnitExpr();
      if (peek().type !== ')') throw new Error("Expected ')' in units");
      next();
    } else if (peek().type === 'IDENT') {
      // 3H: canonicalised — case-folded, synonym-collapsed; the
      // dimensionless spellings (dmnl etc.) canonicalise to no symbol.
      const name = canonicalUnitSymbol(next().value);
      base = name === '' ? {} : { [name]: 1 };
    } else if (peek().type === 'NUM') {
      next(); // a bare number in unit position (typically "1") is dimensionless
      base = {};
    } else {
      throw new Error('Unexpected token in units');
    }
    if (peek().type === '^') {
      next();
      const expTok = next();
      if (expTok.type !== 'NUM') throw new Error('Unit exponent must be a number');
      const scaled = {};
      for (const [k, v] of Object.entries(base)) scaled[k] = v * expTok.value;
      base = scaled;
    }
    return base;
  }

  const result = parseUnitExpr();
  if (peek().type !== 'EOF') throw new Error('Unexpected trailing tokens in units');
  return result;
}

// Parses a free-text units string into a symbol→exponent map. Blank or
// unparseable input returns UNKNOWN — advisory-only, never throws.
export function parseUnitString(str) {
  if (!str || !String(str).trim()) return UNKNOWN;
  try {
    return parseUnitTokens(tokeniseUnit(String(str).trim()));
  } catch (_) {
    return UNKNOWN;
  }
}

export function unitsEqual(a, b) {
  if (a === UNKNOWN || b === UNKNOWN) return true; // can't compare — never flag
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] || 0) !== (b[k] || 0)) return false;
  return true;
}

export function formatUnit(u) {
  if (u === UNKNOWN) return '?';
  const entries = Object.entries(u);
  if (entries.length === 0) return 'dimensionless';
  return entries.map(([k, v]) => (v === 1 ? k : `${k}^${v}`)).join('·');
}

// ── Equation-level inference: a second pass over equations.js's AST ────────
const MATCHING_ARG_FNS = { MAX: [0, 1], MIN: [0, 1], IF_THEN_ELSE: [1, 2], NORMAL: [0, 1], UNIFORM: [0, 1] };
const PASSTHROUGH_FNS = new Set(['ABS', 'DELAY1', 'DELAY3', 'SMOOTH', 'DELAY_FIXED', 'SMOOTH3', 'DELAY_N', 'SMOOTH_N', 'ROUND', 'INTEGER', 'INITIAL',
  // 3I (FN-08): an aggregation of people is people.
  'SUM', 'MEAN', 'VMAX', 'VMIN']);
const RESULT_ARG_FNS = { STEP: 0, PULSE: 0, PULSE_TRAIN: 0 }; // result takes this arg's unit; other args (thresholds/times) unchecked
// numerator/denominator ratio, same unit math as the '/' operator below —
// XIDZ/ZIDZ exist specifically to replace a bare '/' where the denominator
// could be 0, so they should carry exactly the same unit inference '/'
// already does, not fall back to UNKNOWN just because they're function
// calls rather than an operator.
const RATIO_ARG_FNS = { XIDZ: [0, 1], ZIDZ: [0, 1] };

// unitScope: { [variableName]: unitMap | UNKNOWN }
// Returns { unit, mismatches: [{ op, left, right }] } — never throws.
export function inferUnits(ast, unitScope) {
  const mismatches = [];

  function walk(node) {
    if (!node) return UNKNOWN;
    switch (node.type) {
      case 'Num':
        return {};
      case 'Var':
      case 'IndexedVar':
        return (node.name === 'TIME' || node.name === 'DATE') ? UNKNOWN : (unitScope[node.name] ?? UNKNOWN);
      case 'Unary':
        return walk(node.operand);
      case 'BinOp': {
        const l = walk(node.left), r = walk(node.right);
        if (node.op === '+' || node.op === '-') {
          if (l !== UNKNOWN && r !== UNKNOWN && !unitsEqual(l, r)) {
            mismatches.push({ op: node.op, left: l, right: r });
            return UNKNOWN;
          }
          return l !== UNKNOWN ? l : r;
        }
        if (node.op === '*') return (l === UNKNOWN || r === UNKNOWN) ? UNKNOWN : combine(l, r, 1);
        if (node.op === '/') return (l === UNKNOWN || r === UNKNOWN) ? UNKNOWN : combine(l, r, -1);
        if (node.op === '^') {
          if (l === UNKNOWN || node.right.type !== 'Num') return UNKNOWN;
          const scaled = {};
          for (const [k, v] of Object.entries(l)) scaled[k] = v * node.right.value;
          return scaled;
        }
        return UNKNOWN;
      }
      case 'Call': {
        const argUnits = node.args.map(walk);
        if (node.name in MATCHING_ARG_FNS) {
          const [i, j] = MATCHING_ARG_FNS[node.name];
          // A bare numeric literal (e.g. the "0" in MAX(0, rate), the
          // ubiquitous SD "clamp non-negative" idiom) is a wildcard here, not
          // strictly dimensionless — a literal bound has no unit of its own
          // to conflict with the other side's. Only flag when BOTH sides are
          // real (non-literal) expressions with genuinely different units.
          const iIsLiteral = node.args[i]?.type === 'Num';
          const jIsLiteral = node.args[j]?.type === 'Num';
          const a = argUnits[i], b = argUnits[j];
          if (!iIsLiteral && !jIsLiteral && a !== UNKNOWN && b !== UNKNOWN && !unitsEqual(a, b)) {
            mismatches.push({ op: node.name, left: a, right: b });
            return UNKNOWN;
          }
          if (!iIsLiteral && a !== UNKNOWN) return a;
          if (!jIsLiteral && b !== UNKNOWN) return b;
          return a !== UNKNOWN ? a : b;
        }
        if (PASSTHROUGH_FNS.has(node.name)) return argUnits[0] ?? UNKNOWN;
        if (node.name in RESULT_ARG_FNS) return argUnits[RESULT_ARG_FNS[node.name]] ?? UNKNOWN;
        if (node.name in RATIO_ARG_FNS) {
          const [i, j] = RATIO_ARG_FNS[node.name];
          const a = argUnits[i], b = argUnits[j];
          return (a === UNKNOWN || b === UNKNOWN) ? UNKNOWN : combine(a, b, -1);
        }
        // RAMP, SQRT/EXP/LN/LOG/SIN/COS/TAN/MODULO, and anything else — too
        // complex (or not meaningfully unit-checkable — trig/exponential
        // arguments are typically dimensionless) to derive safely.
        return UNKNOWN;
      }
      default:
        return UNKNOWN;
    }
  }

  const unit = walk(ast);
  return { unit, mismatches };
}
