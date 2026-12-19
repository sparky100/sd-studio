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

// Symbols whose CASE carries meaning, checked before case is folded. SI
// prefixes are case-sensitive: MW is a megawatt and mW a milliwatt, a
// factor of a billion apart, and folding both to "mw" made them compare
// as equal. Likewise "Mt" is a megatonne (emissions models are full of
// them), not the metric ton "mt" folded into. Only the spellings below
// are case-sensitive; every other symbol is still case-folded, so
// People ≡ people as before.
const CASE_SENSITIVE_SYMBOLS = {
  mW: 'milliwatt',
  Mt: 'megatonne', MT: 'megatonne', Gt: 'gigatonne', GT: 'gigatonne', kt: 'kilotonne',
};

export function canonicalUnitSymbol(sym) {
  const raw = String(sym);
  if (Object.prototype.hasOwnProperty.call(CASE_SENSITIVE_SYMBOLS, raw)) return CASE_SENSITIVE_SYMBOLS[raw];
  const k = raw.toLowerCase();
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

// ── The unit registry: dimensions and conversion factors ────────────────────
//
// ADR-005 scoped conversion out as "a units ontology, not just consistency
// checking". This is that ontology — a curated table, not a full
// dimensional-analysis system.
//
// Each entry gives a symbol its DIMENSION (a vector over base dimensions)
// and its SCALE (how many base units one of it is). With those two, two
// unit expressions can be compared the way a modeller means them:
//
//   people/month  and  people/year   -> same dimension, scale differs by 12
//   GW            and  MW            -> same dimension, scale differs by 1000
//   people        and  GW            -> different dimensions: an error
//
// Before this, `people/month` and `people/year` compared as *incompatible*
// symbols — a false positive, because they are the same dimension and the
// only thing wrong is the scale.
//
// A symbol that is not in the registry has no known dimension, which
// poisons the whole expression: the comparison falls back to the old
// symbolic equality rather than guessing. Curated on purpose — a registry
// that guessed "any unknown noun is a count" would happily declare
// "megatonnes" and "people" the same dimension.
//
// Base dimensions: m (length), kg (mass), s (time), and one dimension per
// counted noun (COUNTED_NOUNS below). Each currency is its OWN dimension:
// dollars and pounds are not the same dimension, because adding them needs
// an exchange rate the model does not have.
const UNIT_REGISTRY = {
  // ── time (base: second) ──
  // NOMINAL time bases, not calendar averages. A year is 12 months and 4
  // quarters, exactly — that is the SD convention and it is what a
  // modeller means when they say "per year" against "per month". The
  // factor has to come out as a clean 12, not 11.9999945, because the
  // number in the warning is the number the modeller will use to fix
  // their model.
  //
  // These differ very slightly from the calendar averages in
  // src/engine/calendarTime.js (365.2425 days/year, 30.4368 days/month),
  // which answer a different question: how many days to advance a date
  // axis. The units check is about nominal time bases; the date axis is
  // about calendar arithmetic. Both are right for their own job.
  second: { d: { s: 1 }, s: 1 },
  minute: { d: { s: 1 }, s: 60 },
  hour: { d: { s: 1 }, s: 3600 },
  day: { d: { s: 1 }, s: 86400 },
  week: { d: { s: 1 }, s: 604800 },
  month: { d: { s: 1 }, s: 2629800 },    // year / 12
  quarter: { d: { s: 1 }, s: 7889400 }, // year / 4
  year: { d: { s: 1 }, s: 31557600 },   // 365.25 days (the Julian year)
  time: { d: { s: 1 }, s: 1 },

  // ── length (base: metre) ──
  m: { d: { m: 1 }, s: 1 },
  metre: { d: { m: 1 }, s: 1 },
  meter: { d: { m: 1 }, s: 1 },
  km: { d: { m: 1 }, s: 1000 },
  kilometre: { d: { m: 1 }, s: 1000 },
  kilometer: { d: { m: 1 }, s: 1000 },
  cm: { d: { m: 1 }, s: 0.01 },
  mm: { d: { m: 1 }, s: 0.001 },
  mile: { d: { m: 1 }, s: 1609.344 },
  ft: { d: { m: 1 }, s: 0.3048 },
  foot: { d: { m: 1 }, s: 0.3048 },
  inch: { d: { m: 1 }, s: 0.0254 },

  // ── mass (base: kilogram) ──
  kg: { d: { kg: 1 }, s: 1 },
  kilogram: { d: { kg: 1 }, s: 1 },
  g: { d: { kg: 1 }, s: 0.001 },
  gram: { d: { kg: 1 }, s: 0.001 },
  tonne: { d: { kg: 1 }, s: 1000 },
  ton: { d: { kg: 1 }, s: 1000 },
  // "mt" is deliberately NOT registered: written lowercase it is as often
  // meant as megatonnes as metric tons, and a registry that guesses wrong
  // is off by a factor of a million. "Mt"/"kt"/"Gt" are read
  // case-sensitively (see CASE_SENSITIVE_SYMBOLS).
  kilotonne: { d: { kg: 1 }, s: 1e6 },
  megatonne: { d: { kg: 1 }, s: 1e9 },
  gigatonne: { d: { kg: 1 }, s: 1e12 },
  lb: { d: { kg: 1 }, s: 0.45359237 },
  poundmass: { d: { kg: 1 }, s: 0.45359237 },

  // ── volume (base: cubic metre) and area ──
  l: { d: { m: 3 }, s: 0.001 },
  litre: { d: { m: 3 }, s: 0.001 },
  liter: { d: { m: 3 }, s: 0.001 },
  ml: { d: { m: 3 }, s: 0.000001 },
  m3: { d: { m: 3 }, s: 1 },
  m2: { d: { m: 2 }, s: 1 },
  km2: { d: { m: 2 }, s: 1000000 },
  hectare: { d: { m: 2 }, s: 10000 },

  // ── energy (base: joule) ──
  j: { d: { kg: 1, m: 2, s: -2 }, s: 1 },
  joule: { d: { kg: 1, m: 2, s: -2 }, s: 1 },
  kwh: { d: { kg: 1, m: 2, s: -2 }, s: 3600000 },
  mwh: { d: { kg: 1, m: 2, s: -2 }, s: 3600000000 },
  gwh: { d: { kg: 1, m: 2, s: -2 }, s: 3600000000000 },
  btu: { d: { kg: 1, m: 2, s: -2 }, s: 1055.05585 },

  // ── power (base: watt) ──
  w: { d: { kg: 1, m: 2, s: -3 }, s: 1 },
  milliwatt: { d: { kg: 1, m: 2, s: -3 }, s: 0.001 },
  watt: { d: { kg: 1, m: 2, s: -3 }, s: 1 },
  kw: { d: { kg: 1, m: 2, s: -3 }, s: 1000 },
  mw: { d: { kg: 1, m: 2, s: -3 }, s: 1000000 },
  gw: { d: { kg: 1, m: 2, s: -3 }, s: 1000000000 },
  tw: { d: { kg: 1, m: 2, s: -3 }, s: 1000000000000 },
  hp: { d: { kg: 1, m: 2, s: -3 }, s: 745.699872 },

  // ── currency — each is its own dimension ──
  dollar: { d: { dollar: 1 }, s: 1 },
  usd: { d: { dollar: 1 }, s: 1 },
  euro: { d: { euro: 1 }, s: 1 },
  pound: { d: { pound: 1 }, s: 1 },
  gbp: { d: { pound: 1 }, s: 1 },
  yen: { d: { yen: 1 }, s: 1 },

  // Counted things are added below (COUNTED_NOUNS), each its own dimension.
};

// Things you count rather than weigh. Each is its OWN dimension, with a
// scale of 1: people and cars are not interchangeable, so a flow of
// cars/year into a stock of people is a dimensional error, exactly as it
// was under the old symbolic check. (A single shared "count" dimension
// made them compare as equal and silenced that warning.) Giving each noun
// a dimension at all, rather than leaving it unregistered, is what lets
// people/month against people/year be reported as a factor of 12.
const COUNTED_NOUNS = [
  'people', 'item', 'unit', 'order', 'customer', 'household', 'employee',
  'worker', 'patient', 'student', 'vehicle', 'car', 'machine', 'device', 'product',
  'widget', 'animal', 'tree', 'building', 'house', 'farm', 'school', 'hospital',
  'aircraft', 'ship', 'container', 'package', 'email', 'call', 'ticket'
];
for (const noun of COUNTED_NOUNS) UNIT_REGISTRY[noun] = { d: { [noun]: 1 }, s: 1 };

// A symbol's registry entry, or null when it is not registered.
export function unitRegistryEntry(symbol) {
  return UNIT_REGISTRY[symbol] || null;
}

/**
 * The dimension of a unit expression: a vector over base dimensions.
 *
 * Returns UNKNOWN when any symbol in the expression is not in the
 * registry — an unregistered symbol poisons the whole expression rather
 * than being silently dropped, because a partial dimension is worse than
 * none: it would compare "people" and "people/thing" as if the "thing"
 * did not exist.
 */
export function dimensionOf(unitMap) {
  if (unitMap === UNKNOWN) return UNKNOWN;
  const out = {};
  for (const [sym, exp] of Object.entries(unitMap)) {
    const entry = UNIT_REGISTRY[sym];
    if (!entry) return UNKNOWN;
    for (const [k, v] of Object.entries(entry.d)) out[k] = (out[k] || 0) + v * exp;
  }
  for (const k of Object.keys(out)) if (out[k] === 0) delete out[k];
  return out;
}

/**
 * The scale of a unit expression: how many base units one of it is.
 *
 * Returns UNKNOWN when any symbol is not in the registry.
 */
export function scaleOf(unitMap) {
  if (unitMap === UNKNOWN) return UNKNOWN;
  let scale = 1;
  for (const [sym, exp] of Object.entries(unitMap)) {
    const entry = UNIT_REGISTRY[sym];
    if (!entry) return UNKNOWN;
    scale *= Math.pow(entry.s, exp);
  }
  return scale;
}

function dimensionEqual(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] || 0) !== (b[k] || 0)) return false;
  return true;
}

/**
 * Converts a value between two compatible unit expressions.
 *
 * Returns null when the conversion is not possible: the two expressions
 * are different dimensions, or one of them has an unregistered symbol.
 */
export function convertUnits(value, from, to) {
  const df = dimensionOf(from);
  const dt = dimensionOf(to);
  if (df === UNKNOWN || dt === UNKNOWN) return null;
  if (!dimensionEqual(df, dt)) return null;
  const sf = scaleOf(from);
  const st = scaleOf(to);
  if (!Number.isFinite(sf) || !Number.isFinite(st) || st === 0) return null;
  return value * (sf / st);
}

/**
 * Compares two unit expressions the way a modeller means them.
 *
 * status:
 *   'equal'        — the same dimension and the same scale: interchangeable.
 *   'scale'        — the same dimension, different scale. `factor` is how
 *                    many of one there are in one of the other.
 *   'incompatible' — different dimensions: an error.
 *   'unknown'      — not enough information to tell (an unregistered
 *                    symbol, or an unparseable expression).
 */
export function compareUnits(a, b) {
  if (a === UNKNOWN || b === UNKNOWN) return { status: 'unknown' };

  const da = dimensionOf(a);
  const db = dimensionOf(b);
  if (da === UNKNOWN || db === UNKNOWN) {
    // Fall back to the old symbolic comparison: identical symbols are
    // equal, anything else is simply not comparable.
    return unitsEqual(a, b) ? { status: 'equal' } : { status: 'unknown' };
  }

  if (!dimensionEqual(da, db)) return { status: 'incompatible' };

  const sf = scaleOf(a);
  const st = scaleOf(b);
  if (!Number.isFinite(sf) || !Number.isFinite(st) || st === 0) return { status: 'unknown' };

  const factor = sf / st;
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 1e-12) return { status: 'equal' };
  return { status: 'scale', factor };
}

/**
 * The magnitude of a scale difference, as a plain multiplier of at least 1.
 *
 * A ratio of 1/12 means "twelve times smaller", which is what a modeller
 * needs to hear; the raw ratio (1/12) reads oddly in a sentence about
 * how far off a value is.
 */
export function unitFactorMagnitude(factor) {
  if (!Number.isFinite(factor)) return NaN;
  const a = Math.abs(factor);
  return a >= 1 ? a : 1 / a;
}

/**
 * A human-readable factor: "12" rather than "11.999999999999998", and
 * "1/12" when the factor is a small fraction of one.
 */
export function formatUnitFactor(factor) {
  if (!Number.isFinite(factor)) return '?';
  if (Math.abs(factor - 1) < 1e-12) return '1';
  // The 1/n form is checked against the RAW value: rounding first would
  // turn 1/12 into 0.0833333, whose inverse is no longer recognisably 12.
  if (factor > 0 && factor < 1) {
    const inverse = 1 / factor;
    if (Math.abs(inverse - Math.round(inverse)) < 1e-9) return `1/${Math.round(inverse)}`;
  }
  const rounded = Math.abs(factor - Math.round(factor)) < 1e-9 ? Math.round(factor) : Number(factor.toPrecision(6));
  return String(rounded);
}

// ── Equation-level inference: a second pass over equations.js's AST ────────
const MATCHING_ARG_FNS = { MAX: [0, 1], MIN: [0, 1], IF_THEN_ELSE: [1, 2], NORMAL: [0, 1], UNIFORM: [0, 1], PINK_NOISE: [0, 1] };
const PASSTHROUGH_FNS = new Set(['ABS', 'DELAY1', 'DELAY3', 'SMOOTH', 'DELAY_FIXED', 'SMOOTH3', 'DELAY_N', 'SMOOTH_N', 'ROUND', 'INTEGER', 'FLOOR', 'INITIAL',
  // 3I (FN-08): an aggregation of people is people.
  'SUM', 'MEAN', 'VMAX', 'VMIN']);
const RESULT_ARG_FNS = { STEP: 0, PULSE: 0, PULSE_TRAIN: 0, SAMPLE_ON_CHANGE: 1 }; // result takes this arg's unit; other args (thresholds/times) unchecked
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
        // DATA(series[, fallback]): the unit is the evidence record's unit
        // (the validator puts it in the scope as `__data:<series>`); the
        // fallback must match it, like the branches of IF_THEN_ELSE.
        if (node.name === 'DATA' && node.args[0]?.type === 'Var') {
          const series = unitScope[`__data:${node.args[0].name}`] ?? UNKNOWN;
          if (node.args[1] === undefined) return series;
          const fb = walk(node.args[1]);
          if (node.args[1].type !== 'Num' && series !== UNKNOWN && fb !== UNKNOWN && !unitsEqual(series, fb)) {
            mismatches.push({ op: 'DATA', left: series, right: fb });
            return UNKNOWN;
          }
          return series !== UNKNOWN ? series : fb;
        }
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
          // A call with a missing argument has no second unit to compare.
          // The editor inserts IF_THEN_ELSE() and MAX() with the caret inside
          // the parens, and a formula is half-typed at least once on its way
          // to being written, so this is a normal state, not an edge case.
          // Returning UNKNOWN keeps this function's "never throws" contract —
          // a malformed call crashing unitsEqual used to take the whole app
          // down through validateModel — and leaves arity to the parser.
          if (a === undefined || b === undefined) return UNKNOWN;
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
          // Same missing-argument case as the matching-arg functions above
          // (XIDZ(a) while it is still being typed): a ratio needs both sides.
          if (a === undefined || b === undefined) return UNKNOWN;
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
