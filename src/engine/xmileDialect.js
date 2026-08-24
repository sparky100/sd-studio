// Vensim/Stella dialect -> Loop equation-syntax translator, for XMILE import
// robustness (Phase 4 of the engine-expansion plan). Pure — no React/DOM/
// Supabase, runs in browser, Worker, and Node, same as xmile.js.
//
// translateXmileEquation(eqnText, warnings, vendor) -> transformed text.
// Never throws: on any failure it pushes a warning describing what couldn't
// be translated and returns the ORIGINAL text unchanged, so xmile.js's
// existing "import, then validate/parse normally" flow surfaces a clear
// parse error to the user later rather than this file silently discarding
// content or guessing wrong.
//
// Scope (core, locked with the user before implementation):
//  - IF ... THEN ... ELSE ... infix syntax -> IF_THEN_ELSE(cond, then, else)
//    — real recursive-descent parsing (this file's own tokenizer/parser
//    below), nesting-safe, NOT a regex transform.
//  - :AND: / :OR: / :NOT: (Vensim's colon-wrapped logical operators) -> bare
//    AND / OR / NOT (Loop's own keyword operators).
//  - Function-name (and TIME/DATE) case normalization — Vensim/Stella don't
//    enforce Loop's all-caps convention. Ordinary variable names are NEVER
//    case-folded (only identifiers matching a known built-in, case-
//    insensitively).
//  - PULSE argument remapping — vendor-aware, but only for the one mapping
//    this file has real confidence about (Vensim's 2-argument
//    PULSE(start, duration), implicit height 1). Every other vendor, and
//    every other argument count, degrades to a warning rather than a guess
//    — see the PULSE handling below for why.
//  - RANDOM UNIFORM(min, max, seed) / RANDOM NORMAL(min, max, mean, stdev,
//    seed) (4H/FN-20) — Vensim's two-word RANDOM function names, remapped
//    to Loop's own UNIFORM/NORMAL builtins with a warning about what got
//    dropped (the seed always; RANDOM NORMAL's [min, max] clamp too, since
//    Loop's NORMAL has none). See remapRandomArgs below.
//  - Vensim's WITH LOOKUP(input, ((x,y),…)) inline-table syntax (4H/FN-20)
//    — synthesizes a real table-function object, via the separate opt-in
//    translateEquationWithTables() below (translateXmileEquation itself
//    still leaves it untouched — see that function's own comment for why).
//
// Explicitly NOT attempted (real, remaining gaps, not silently dropped):
//  - the space-separated "IF THEN ELSE(cond, then, else)" FUNCTION-CALL
//    variant some Vensim versions also accept alongside the infix form used
//    here — only the infix form is handled.
//  - any vendor's PULSE/PULSE TRAIN semantics beyond the one case above.
//  - RANDOM POISSON/RANDOM EXPONENTIAL/RANDOM... beyond UNIFORM/NORMAL —
//    left unchanged with a warning, same "only well-documented cases"
//    restraint as PULSE.

import { FUNCTION_CATALOG, BARE_IDENT_RE } from './equations.js';

const CANONICAL_FN_BY_UPPER = new Map(FUNCTION_CATALOG.map(f => [f.name, f.name])); // already uppercase keys
const KEYWORDS = new Set(['IF', 'THEN', 'ELSE', 'AND', 'OR', 'NOT']);

// ── Tokeniser ─────────────────────────────────────────────────────────────
// A superset of equations.js's own tokenizer: same core token set, plus
// recognition of Vensim's `:AND:`/`:OR:`/`:NOT:` colon-wrapped operators
// (normalized here into plain IDENT tokens with the bare keyword value, so
// the parser below never needs to special-case the colon spelling — see
// TT.IDENT handling in parseAnd/parseOr/parseNot).
const TT = {
  NUM: 'NUM', IDENT: 'IDENT', COMPARE: 'COMPARE',
  PLUS: '+', MINUS: '-', STAR: '*', SLASH: '/', CARET: '^',
  LPAREN: '(', RPAREN: ')', COMMA: ',',
  LBRACKET: '[', RBRACKET: ']', EOF: 'EOF',
};

function tokenise(src, state) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (' \t\r\n'.includes(c)) { i++; continue; }

    if ((c >= '0' && c <= '9') || c === '.') {
      let s = '';
      while (i < src.length && ((src[i] >= '0' && src[i] <= '9') || src[i] === '.' || src[i] === 'e' || src[i] === 'E'
        || ((src[i] === '+' || src[i] === '-') && (src[i - 1] === 'e' || src[i - 1] === 'E')))) s += src[i++];
      const v = parseFloat(s);
      if (isNaN(v)) throw new Error(`'${s}' isn't a valid number.`);
      // A literal written with an 'e'/'E' exponent (this tokenizer accepts
      // it; Loop's own tokenizer — equations.js — has no exponent support
      // at all) is NOT valid Loop syntax as given, regardless of whether it
      // happens to print back the same way — must force re-serialization
      // through formatNumber() even if nothing else in the equation needed
      // translating.
      if (/e/i.test(s)) state.transformed = true;
      tokens.push({ type: TT.NUM, value: v });
      continue;
    }

    if (c === '"') {
      let s = '';
      i++;
      while (i < src.length && src[i] !== '"') s += src[i++];
      if (i >= src.length) throw new Error(`Quoted name "${s}" is missing its closing quote.`);
      i++;
      tokens.push({ type: TT.IDENT, value: s, quoted: true });
      continue;
    }

    // Vensim's :AND: / :OR: / :NOT: — a colon, an identifier, a colon.
    if (c === ':') {
      let j = i + 1;
      let s = '';
      while (j < src.length && /[A-Za-z]/.test(src[j])) s += src[j++];
      if (src[j] === ':' && s.length > 0) {
        const upper = s.toUpperCase();
        if (upper === 'AND' || upper === 'OR' || upper === 'NOT') {
          tokens.push({ type: TT.IDENT, value: upper });
          state.transformed = true; // ':AND:' etc. is never valid Loop syntax as-is
          i = j + 1;
          continue;
        }
      }
      throw new Error(`Unrecognised ':${s}:'-style operator.`);
    }

    if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c === '_') {
      let s = '';
      while (i < src.length && (
        (src[i] >= 'A' && src[i] <= 'Z') || (src[i] >= 'a' && src[i] <= 'z') ||
        (src[i] >= '0' && src[i] <= '9') || src[i] === '_'
      )) s += src[i++];
      tokens.push({ type: TT.IDENT, value: s });
      continue;
    }

    if ('+-*/^(),[]'.includes(c)) {
      tokens.push({ type: c, value: c });
      i++;
      continue;
    }

    if (c === '<' || c === '>' || c === '=') {
      let s = c;
      i++;
      if (c === '<' && src[i] === '=') { s = '<='; i++; }
      else if (c === '<' && src[i] === '>') { s = '<>'; i++; }
      else if (c === '>' && src[i] === '=') { s = '>='; i++; }
      tokens.push({ type: TT.COMPARE, value: s });
      continue;
    }

    throw new Error(`'${c}' isn't a recognised character.`);
  }
  tokens.push({ type: TT.EOF, value: '' });
  return tokens;
}

// ── Parser ────────────────────────────────────────────────────────────────
// Grammar mirrors equations.js's own operator-precedence climb, extended
// with an `ifExpr` production at the base level (an IF...THEN...ELSE
// produces one value, just like a number or a function call, and can nest
// anywhere a value is expected — condition/then/else are each a full
// expression, matching Vensim's own semantics). `state.transformed` is set
// whenever something actually changes relative to the source text — the
// caller uses it to decide whether re-serializing is even necessary, which
// is what gives files with no dialect markers a guaranteed byte-identical
// no-op rather than a merely-equivalent rewrite.
function createParser(tokens, state) {
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  function expect(type) {
    const t = next();
    if (t.type !== type) throw new Error(`Expected '${type}' but found '${t.value || t.type}'.`);
    return t;
  }
  function identIs(word) {
    return peek().type === TT.IDENT && !peek().quoted && peek().value.toUpperCase() === word;
  }

  // Vensim WITH LOOKUP's second argument: a literal, parenthesized,
  // comma-separated list of (x, y) NUMBER pairs — not general expressions
  // (Vensim itself only allows literal numbers here), so this is a small
  // dedicated grammar rather than reusing parseOr for the pair contents.
  function parseLookupPairs() {
    function parseSignedNum() {
      const neg = peek().type === TT.MINUS;
      if (neg) next();
      const tok = expect(TT.NUM);
      return neg ? -tok.value : tok.value;
    }
    function parsePair() {
      expect(TT.LPAREN);
      const x = parseSignedNum();
      expect(TT.COMMA);
      const y = parseSignedNum();
      expect(TT.RPAREN);
      return { x, y };
    }
    expect(TT.LPAREN);
    const pairs = [parsePair()];
    while (peek().type === TT.COMMA) { next(); pairs.push(parsePair()); }
    expect(TT.RPAREN);
    return pairs;
  }

  function parseOr() {
    let left = parseAnd();
    while (identIs('OR')) { next(); left = { type: 'BinOp', op: 'OR', left, right: parseAnd() }; }
    return left;
  }
  function parseAnd() {
    let left = parseNot();
    while (identIs('AND')) { next(); left = { type: 'BinOp', op: 'AND', left, right: parseNot() }; }
    return left;
  }
  function parseNot() {
    if (identIs('NOT')) { next(); return { type: 'Not', operand: parseNot() }; }
    return parseComparison();
  }
  function parseComparison() {
    const left = parseExpression();
    if (peek().type === TT.COMPARE) { const op = next().value; return { type: 'BinOp', op, left, right: parseExpression() }; }
    return left;
  }
  function parseExpression() {
    let left = parseTerm();
    while (peek().type === TT.PLUS || peek().type === TT.MINUS) { const op = next().value; left = { type: 'BinOp', op, left, right: parseTerm() }; }
    return left;
  }
  function parseTerm() {
    let left = parsePower();
    while (peek().type === TT.STAR || peek().type === TT.SLASH) { const op = next().value; left = { type: 'BinOp', op, left, right: parsePower() }; }
    return left;
  }
  function parsePower() {
    const base = parseUnary();
    if (peek().type === TT.CARET) { next(); return { type: 'BinOp', op: '^', left: base, right: parsePower() }; }
    return base;
  }
  function parseUnary() {
    if (peek().type === TT.MINUS) { next(); return { type: 'Unary', op: '-', operand: parseUnary() }; }
    return parseBase();
  }

  function parseBase() {
    const t = peek();

    if (t.type === TT.NUM) { next(); return { type: 'Num', value: t.value }; }

    if (t.type === TT.LPAREN) { next(); const e = parseOr(); expect(TT.RPAREN); return e; }

    if (t.type === TT.IDENT) {
      if (identIs('IF')) {
        next();
        const cond = parseOr();
        if (!identIs('THEN')) throw new Error("Expected 'THEN' after IF condition.");
        next();
        const thenVal = parseOr();
        if (!identIs('ELSE')) throw new Error("Expected 'ELSE' after IF...THEN value.");
        next();
        const elseVal = parseOr();
        state.transformed = true;
        return { type: 'Call', name: 'IF_THEN_ELSE', args: [cond, thenVal, elseVal] };
      }

      // 4H (FN-20): Vensim's WITH LOOKUP(input, ((x1,y1),(x2,y2),…)) inline
      // table syntax — the one gap this file's own header used to call
      // "Explicitly NOT attempted" (synthesizing a whole new table-function
      // object is a bigger step than a syntax rewrite). Only fires when the
      // caller opted in via `state.tables` (translateEquationWithTables,
      // below) — an ordinary translateXmileEquation call still leaves this
      // construct untouched (falls through to the generic identifier path,
      // then a parse error, same as before this PR), since XMILE's own
      // <eqn> text realistically never carries raw Vensim WITH LOOKUP
      // syntax (a proper XMILE export already converts it to <gf>) — this
      // is a `.mdl`-import-specific need, wired up in mdlImport.js.
      if (identIs('WITH') && state.tables) {
        const withLookahead = tokens[pos + 1];
        if (withLookahead && withLookahead.type === TT.IDENT && !withLookahead.quoted && withLookahead.value.toUpperCase() === 'LOOKUP') {
          next(); next(); // consume 'WITH' and 'LOOKUP'
          expect(TT.LPAREN);
          const inputExpr = parseOr();
          expect(TT.COMMA);
          const xyData = parseLookupPairs();
          expect(TT.RPAREN);
          state.transformed = true;
          const tableName = state.makeTableName ? state.makeTableName() : `LookupTable${state.tables.length + 1}`;
          state.tables.push({ name: tableName, xyData });
          return { type: 'Call', name: 'LOOKUP', args: [{ type: 'Var', name: tableName }, inputExpr] };
        }
      }

      // 4H (FN-20): Vensim's RANDOM UNIFORM(...)/RANDOM NORMAL(...) — a
      // SPACE-separated two-word function name, not a single identifier,
      // so it needs its own two-token lookahead rather than falling
      // through to the generic single-name Call handling below. Only
      // UNIFORM and NORMAL are remapped with real confidence (see
      // remapRandomArgs) — the same "one well-documented case, everything
      // else left alone and flagged" restraint PULSE already uses;
      // "RANDOM" not followed by one of those two words falls through to
      // the ordinary identifier path unchanged (surfaces as a parse error
      // later if it genuinely isn't valid Loop syntax, same as any other
      // untranslatable construct).
      if (identIs('RANDOM')) {
        const lookahead = tokens[pos + 1];
        const kind = (lookahead && lookahead.type === TT.IDENT && !lookahead.quoted) ? lookahead.value.toUpperCase() : null;
        if (kind === 'UNIFORM' || kind === 'NORMAL') {
          next(); next(); // consume 'RANDOM' and 'UNIFORM'/'NORMAL'
          expect(TT.LPAREN);
          const args = [];
          if (peek().type !== TT.RPAREN) {
            args.push(parseOr());
            while (peek().type === TT.COMMA) { next(); args.push(parseOr()); }
          }
          expect(TT.RPAREN);
          state.transformed = true;
          return remapRandomArgs(kind, args, state);
        }
      }

      next();
      const rawName = t.value;

      if (peek().type === TT.LPAREN) {
        next();
        const args = [];
        if (peek().type !== TT.RPAREN) {
          args.push(parseOr());
          while (peek().type === TT.COMMA) { next(); args.push(parseOr()); }
        }
        expect(TT.RPAREN);
        const canonical = CANONICAL_FN_BY_UPPER.get(rawName.toUpperCase());
        let name = canonical || rawName;
        if (canonical && canonical !== rawName) state.transformed = true;
        if (name === 'PULSE') {
          const remapped = remapPulseArgs(args, state);
          return { type: 'Call', name, args: remapped };
        }
        return { type: 'Call', name, args };
      }

      if (peek().type === TT.LBRACKET) {
        next();
        const indices = [expect(TT.IDENT).value];
        while (peek().type === TT.COMMA) { next(); indices.push(expect(TT.IDENT).value); }
        expect(TT.RBRACKET);
        return { type: 'IndexedVar', name: rawName, indices };
      }

      const upper = rawName.toUpperCase();
      if (!t.quoted && (upper === 'TIME' || upper === 'DATE')) {
        if (upper !== rawName) state.transformed = true;
        return { type: 'Var', name: upper };
      }
      return { type: 'Var', name: rawName };
    }

    throw new Error(`Expected a number, a name, or '(' but found '${t.value || t.type}'.`);
  }

  return { parseOr, getPos: () => pos };
}

// Vensim's documented 2-argument PULSE(start, duration) produces a pulse of
// implicit magnitude 1 — different ARGUMENT COUNT from Loop's own 3-argument
// PULSE(height, start, width), not just a different order, so this can't be
// a blind positional remap. Only this one, well-documented case is remapped
// with real confidence (and still warns, since inserting an implicit height
// is a genuine assumption the user should double-check); every other
// vendor, and every other argument count, is left completely unchanged and
// flagged — guessing at unfamiliar vendor semantics risks a silently WRONG
// import, which is worse than an equation the user has to look at once.
function remapPulseArgs(args, state) {
  if (args.length === 3) return args; // already Loop's own shape — no-op
  if (state.vendor && state.vendor.toLowerCase().includes('vensim') && args.length === 2) {
    state.transformed = true;
    state.warnings.push(`PULSE: assumed Vensim's PULSE(start, duration) form (implicit height 1) and rewrote it as PULSE(1, start, duration) — please verify the imported height/timing.`);
    return [{ type: 'Num', value: 1 }, args[0], args[1]];
  }
  state.warnings.push(`PULSE: found ${args.length} argument(s) (Loop expects 3: height, start, width) and the source vendor's PULSE argument order isn't one this importer has a confident mapping for — left unchanged, please review this equation.`);
  return args;
}

// 4H (FN-20): RANDOM UNIFORM(min, max, seed) -> UNIFORM(min, max) and
// RANDOM NORMAL(min, max, mean, stdev, seed) -> NORMAL(mean, stdev), the two
// well-documented Vensim RANDOM forms. Both drop the trailing seed
// argument (Loop seeds an entire run, not one draw — see distributions.js's
// createPrng) and warn about it; RANDOM NORMAL additionally drops the
// [min, max] clamp, since Loop's NORMAL has no such parameter, and warns
// about THAT separately since an unclamped draw is a real behavioural
// difference, not just lost metadata. An argument count that doesn't match
// either documented shape throws (caught by translateXmileEquation's own
// try/catch, same "leave the original text, warn, never guess" contract
// every other unrecognised construct gets) rather than silently mis-mapping
// positional arguments.
function remapRandomArgs(kind, args, state) {
  if (kind === 'UNIFORM') {
    if (args.length !== 3) throw new Error(`RANDOM UNIFORM: expected 3 arguments (min, max, seed), found ${args.length}.`);
    state.warnings.push('RANDOM UNIFORM(min, max, seed) rewritten as UNIFORM(min, max) — Loop seeds an entire run, not one call, so the seed argument was dropped.');
    return { type: 'Call', name: 'UNIFORM', args: [args[0], args[1]] };
  }
  // kind === 'NORMAL'
  if (args.length !== 5) throw new Error(`RANDOM NORMAL: expected 5 arguments (min, max, mean, stdev, seed), found ${args.length}.`);
  state.warnings.push("RANDOM NORMAL(min, max, mean, stdev, seed) rewritten as NORMAL(mean, stdev) — Loop's NORMAL has no [min, max] clamp and seeds an entire run rather than one call, so both the clamp and the seed argument were dropped; please verify the unclamped distribution is acceptable here.");
  return { type: 'Call', name: 'NORMAL', args: [args[2], args[3]] };
}

// ── Serializer ────────────────────────────────────────────────────────────
// Deliberately over-parenthesizes rather than trying to reproduce minimal,
// precedence-aware output — a correctness/simplicity trade-off, not an
// oversight: this text is only ever re-parsed by Loop's own parser (see
// xmile.js's call sites), and a slightly more bracketed but UNAMBIGUOUSLY
// correct equation beats a prettier one that risks a subtle precedence bug
// in a from-scratch reimplementation of equations.js's own precedence
// climb. Any node type reachable here is quoted the same way
// equations.js's own renameIdentifierInEquation does (BARE_IDENT_RE).
// Loop's own tokenizer (equations.js) only ever accumulates digits and '.'
// for a number — it has no concept of 'e'/'E' exponent notation. Plain
// `String(value)` switches to exponential form for very large (>=1e21) or
// very small (<1e-6-ish) magnitudes, which would silently mis-tokenize on
// re-parse (a lone "e" reads as the start of a new identifier). This
// virtually never fires for realistic SD model constants, but a
// dialect-imported file's literal values aren't under this app's control,
// so it's worth getting right rather than assuming.
function formatNumber(value) {
  const s = String(value);
  if (!/e/i.test(s)) return s;
  return value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
}

function serialize(node) {
  switch (node.type) {
    case 'Num': return formatNumber(node.value);
    case 'Var': return BARE_IDENT_RE.test(node.name) ? node.name : `"${node.name}"`;
    case 'IndexedVar': {
      const name = BARE_IDENT_RE.test(node.name) ? node.name : `"${node.name}"`;
      return `${name}[${node.indices.join(', ')}]`;
    }
    case 'Unary': return `-(${serialize(node.operand)})`;
    case 'Not': return `NOT (${serialize(node.operand)})`;
    case 'BinOp': return `(${serialize(node.left)} ${node.op} ${serialize(node.right)})`;
    case 'Call': return `${node.name}(${node.args.map(serialize).join(', ')})`;
    default: throw new Error(`Cannot serialize AST node type '${node.type}'.`);
  }
}

// ── Public entry point ───────────────────────────────────────────────────
// eqnText: the raw <eqn> text from the XMILE file.
// warnings: the SAME array xmile.js's importer already threads through
// every other warning it collects — this function only ever pushes to it,
// never replaces it.
// vendor: xmile.js's parsed header.vendor (a free-text string, may be
// undefined for a file with no vendor declared).
export function translateXmileEquation(eqnText, warnings, vendor) {
  if (typeof eqnText !== 'string' || eqnText.trim() === '') return eqnText;
  const state = { transformed: false, warnings, vendor };
  try {
    const tokens = tokenise(eqnText.trim(), state);
    const parser = createParser(tokens, state);
    const ast = parser.parseOr();
    const pos = parser.getPos();
    if (tokens[pos].type !== TT.EOF) {
      throw new Error(`Unexpected content after a complete expression (starting at '${tokens[pos].value || tokens[pos].type}').`);
    }
    if (!state.transformed) return eqnText; // byte-identical no-op — nothing to change
    return serialize(ast);
  } catch (e) {
    warnings.push(`Could not translate equation "${eqnText}" — imported as-is, please review: ${e.message}`);
    return eqnText;
  }
}

// 4H (FN-20): translateXmileEquation's counterpart for a caller that also
// wants Vensim's WITH LOOKUP(input, ((x,y),…)) synthesized into real table
// functions — mdlImport.js, currently the only caller (see the WITH LOOKUP
// handling in parseBase above for why this is opt-in rather than folded
// into translateXmileEquation itself). Every other dialect transform
// (IF/THEN/ELSE, :AND:/:OR:/:NOT:, RANDOM UNIFORM/NORMAL, PULSE, case
// normalisation) still applies identically — this is a strict superset of
// translateXmileEquation's own translation, not a separate code path.
//
// makeTableName(): () => string — called once per WITH LOOKUP found, must
// return a fresh, unique table name (mdlImport.js's own slugId-backed
// generator, so a synthesized table's id/name never collides with a real
// model variable). Returns { text, tables }: `tables` is
// `[{ name, xyData }]`, one entry per WITH LOOKUP synthesized from this ONE
// equation (usually 0 or 1, never more than the equation's own WITH LOOKUP
// call count) — empty when nothing was found.
export function translateEquationWithTables(eqnText, warnings, vendor, makeTableName) {
  if (typeof eqnText !== 'string' || eqnText.trim() === '') return { text: eqnText, tables: [] };
  const state = { transformed: false, warnings, vendor, tables: [], makeTableName };
  try {
    const tokens = tokenise(eqnText.trim(), state);
    const parser = createParser(tokens, state);
    const ast = parser.parseOr();
    const pos = parser.getPos();
    if (tokens[pos].type !== TT.EOF) {
      throw new Error(`Unexpected content after a complete expression (starting at '${tokens[pos].value || tokens[pos].type}').`);
    }
    if (!state.transformed) return { text: eqnText, tables: [] };
    return { text: serialize(ast), tables: state.tables };
  } catch (e) {
    warnings.push(`Could not translate equation "${eqnText}" — imported as-is, please review: ${e.message}`);
    return { text: eqnText, tables: [] };
  }
}

// 4H (FN-20): mdlImport.js's own need — decomposing a Vensim stock's
// INTEG(net, init) net expression into separately-signed +/- terms (each
// becomes its own flow: a plain-addition term is an inflow, a subtracted
// one an outflow). Kept here rather than in mdlImport.js so the tokenizer/
// parser/serializer stay private to this file; the caller only ever sees
// plain text in and text-with-sign out, same "opt-in helper on top of the
// same shared grammar" shape translateEquationWithTables uses.
//
// Sign propagates correctly through arbitrary +/- nesting, parenthesized
// or not (`a - (b - c)` and `a - b + c` both decompose to the same three
// signed terms) — a term hits something OTHER than +/-/unary-minus (a
// product, a function call, a bare reference used as one whole term) and
// that whole subtree becomes ONE term, at whatever sign got propagated
// down to it. Returns null (never partial/wrong output) when the text
// doesn't parse at all — the caller's own documented fallback ("a
// non-decomposable net expression becomes a single net biflow") applies.
export function parseVensimNetTerms(text) {
  if (typeof text !== 'string' || text.trim() === '') return null;
  try {
    const state = { transformed: false, warnings: [], vendor: undefined };
    const tokens = tokenise(text.trim(), state);
    const parser = createParser(tokens, state);
    const ast = parser.parseOr();
    const pos = parser.getPos();
    if (tokens[pos].type !== TT.EOF) return null;

    const terms = [];
    function walk(node, sign) {
      if (node.type === 'BinOp' && (node.op === '+' || node.op === '-')) {
        walk(node.left, sign);
        walk(node.right, node.op === '-' ? -sign : sign);
      } else if (node.type === 'Unary') {
        walk(node.operand, -sign);
      } else {
        terms.push({ sign, text: serialize(node) });
      }
    }
    walk(ast, 1);
    return terms;
  } catch {
    return null;
  }
}
