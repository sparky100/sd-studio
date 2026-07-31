// Recursive-descent equation parser and evaluator.
// NO eval(), NO new Function() — ever.
// One parser for both validation (validateModel) and evaluation (integrator).
//
// Exports:
//   parseEquation(expression, variableNames) → { ok: true, ast } | { ok: false, error }
//   compileEquation(ast) → (scope, rng) => number — compiles once, see below
//   evaluateEquation(ast, scope, rng) → number
//   getReferencedVariables(ast) → Set<string>
//   getDelayTimeConstants(ast) → number[]
//
// Evaluation strategy: compileNode(ast) turns the AST into a tree of plain
// JS closures ONCE — e.g. a BinOp('+') node compiles its left/right children
// once and returns `(scope, rng) => l(scope, rng) + r(scope, rng)`. This is
// ordinary closure composition, NOT code generation — no eval()/new Function()
// anywhere, satisfying the rule above. The win: `switch(node.type)` /
// `switch(node.op)` / `switch(name)` all resolve ONCE per node at compile
// time (picking which closure shape to build) instead of on every single
// evaluation. evaluateEquation() memoizes the compiled closure per `ast`
// object identity (WeakMap) so repeated evaluation of the same cached AST —
// exactly what integrator.js does every RK4 sub-step, every timestep — pays
// the compile cost once. See docs/decisions/ADR-020-compiled-equation-evaluation.md.

import { interpolateTable } from './tableInterpolation.js';

// ── Token types ───────────────────────────────────────────────────────────────
const TT = {
  NUM: 'NUM', IDENT: 'IDENT', COMPARE: 'COMPARE',
  PLUS: '+', MINUS: '-', STAR: '*', SLASH: '/', CARET: '^',
  LPAREN: '(', RPAREN: ')', COMMA: ',',
  LBRACKET: '[', RBRACKET: ']', EOF: 'EOF',
};

// ── Tokeniser ─────────────────────────────────────────────────────────────────
function tokenise(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (' \t\r\n'.includes(c)) { i++; continue; }

    if ((c >= '0' && c <= '9') || c === '.') {
      let s = '';
      while (i < src.length && ((src[i] >= '0' && src[i] <= '9') || src[i] === '.')) s += src[i++];
      const v = parseFloat(s);
      if (isNaN(v)) throw new Error(`Invalid number: '${s}'`);
      tokens.push({ type: TT.NUM, value: v });
      continue;
    }

    // Quoted identifier — the Vensim convention for a variable name that
    // isn't a valid bare identifier (contains spaces, starts with a digit,
    // etc.). Model authoring intentionally allows human-readable names like
    // "Growth Rate"; the bare-identifier branch below can't tokenise a space
    // mid-name, so this is the only way to reference one in an equation.
    if (c === '"') {
      let s = '';
      i++; // consume opening quote
      while (i < src.length && src[i] !== '"') s += src[i++];
      if (i >= src.length) throw new Error(`Unterminated quoted name: '"${s}'`);
      i++; // consume closing quote
      tokens.push({ type: TT.IDENT, value: s });
      continue;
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

    throw new Error(`Unknown character '${c}' at position ${i}`);
  }
  tokens.push({ type: TT.EOF, value: '' });
  return tokens;
}

// ── Built-in functions ────────────────────────────────────────────────────────
// Single source of truth for both the parser's function whitelist and the
// equation editor's insertable function picker — signature/description/
// category/plainName/example/whenToUse/vsRelated here are UI-facing text,
// but the name list itself must stay authoritative for what the grammar
// actually accepts.
export const FUNCTION_CATALOG = [
  { name: 'MAX', signature: 'MAX(a, b)', description: 'Larger of two values',
    category: 'logic', plainName: 'Maximum',
    example: 'MAX(Production, Minimum_Output)',
    whenToUse: 'Use to enforce a floor — the result never drops below the second value.' },
  { name: 'MIN', signature: 'MIN(a, b)', description: 'Smaller of two values',
    category: 'logic', plainName: 'Minimum',
    example: 'MIN(Inventory, Capacity)',
    whenToUse: 'Use to enforce a ceiling — the result never exceeds the second value.' },
  { name: 'ABS', signature: 'ABS(x)', description: 'Absolute value',
    category: 'logic', plainName: 'Absolute value',
    example: 'ABS(Desired_Inventory - Inventory)',
    whenToUse: 'Use when you only care about the size of a gap, not its direction.' },
  { name: 'IF_THEN_ELSE', signature: 'IF_THEN_ELSE(cond, a, b)', description: 'a if cond is nonzero, else b',
    category: 'logic', plainName: 'Conditional (if/then/else)',
    example: 'IF_THEN_ELSE(Temperature > Setpoint, 0, Heater_Power)',
    whenToUse: 'Use for a hard switch between two formulas based on a condition.' },
  { name: 'STEP', signature: 'STEP(height, time)', description: 'Step from 0 to height at the given time',
    category: 'test-inputs', plainName: 'Step input',
    example: 'STEP(100, 10)',
    whenToUse: 'Use to simulate a sudden, permanent change at a known moment — e.g. a policy taking effect.' },
  { name: 'RAMP', signature: 'RAMP(slope, start, end)', description: 'Linear ramp between start and end time',
    category: 'test-inputs', plainName: 'Ramp input',
    example: 'RAMP(5, 0, 20)',
    whenToUse: 'Use to simulate a gradual, linear change over a known window — e.g. a phased rollout.' },
  { name: 'PULSE', signature: 'PULSE(height, start, width)', description: 'Pulse of the given height and width',
    category: 'test-inputs', plainName: 'Pulse input',
    example: 'PULSE(50, 5, 1)',
    whenToUse: 'Use to simulate a brief, temporary shock — e.g. a one-time promotion or shortage.' },
  { name: 'NORMAL', signature: 'NORMAL(mean, stddev)', description: 'Random draw from a normal distribution',
    category: 'randomness', plainName: 'Normal (bell-curve) random draw',
    example: 'NORMAL(100, 15)',
    whenToUse: 'Use when noise clusters around a typical value — most real-world variation.' },
  { name: 'UNIFORM', signature: 'UNIFORM(min, max)', description: 'Random draw from a uniform distribution',
    category: 'randomness', plainName: 'Uniform random draw',
    example: 'UNIFORM(0, 10)',
    whenToUse: 'Use when any value in a range is equally likely, with no typical/central value.' },
  { name: 'DELAY1', signature: 'DELAY1(input, delayTime)', description: 'First-order exponential delay',
    category: 'delays', plainName: 'Simple exponential delay',
    example: 'DELAY1(Orders, 4)',
    vsRelated: 'vs DELAY3: DELAY1 responds faster to changes but has a less realistic "S-shaped" ramp-up. vs SMOOTH: identical math — use DELAY1 to describe a lag in material/information flow, SMOOTH to describe averaging out noise (same formula, different intent).' },
  { name: 'DELAY3', signature: 'DELAY3(input, delayTime)', description: 'Third-order exponential delay',
    category: 'delays', plainName: 'Smoothed (3-stage) exponential delay',
    example: 'DELAY3(Orders, 4)',
    vsRelated: 'vs DELAY1: more realistic S-shaped response for something that takes multiple stages (e.g. hiring → training → productive) — same total delay time, smoother ramp-up.' },
  { name: 'SMOOTH', signature: 'SMOOTH(input, smoothTime)', description: 'Exponential smoothing (first-order)',
    category: 'delays', plainName: 'Exponential smoothing',
    example: 'SMOOTH(Perceived_Demand, 3)',
    vsRelated: 'Mathematically identical to DELAY1 — use SMOOTH when modeling perception/averaging (e.g. "perceived demand"), DELAY1 when modeling a physical/informational lag.' },
  { name: 'DELAY_FIXED', signature: 'DELAY_FIXED(input, delayTime, initial)', description: 'Fixed-length (pipeline) delay',
    category: 'delays', plainName: 'Fixed (pipeline) delay',
    example: 'DELAY_FIXED(Shipments_Sent, 2, 0)',
    vsRelated: 'vs DELAY1/DELAY3: those spread input over a range of past times (exponential); DELAY_FIXED reproduces the input exactly N time units later with no spreading — use for things that always take exactly that long, like a fixed shipping time.' },
  { name: 'LOOKUP', signature: 'LOOKUP(tableName, x)', description: 'Look up x in a table function by name',
    category: 'lookup', plainName: 'Table lookup',
    example: 'LOOKUP(Price_Sensitivity_Table, Price)',
    whenToUse: 'Use when a relationship is easier to sketch as a curve than write as a formula — pairs with a Table Function you\'ve defined.' },
];
const DELAY_FNS = new Set(['DELAY1', 'DELAY3', 'SMOOTH', 'DELAY_FIXED']);
const BUILTIN_FNS = new Set(FUNCTION_CATALOG.map(f => f.name));

// UI-facing display names for FUNCTION_CATALOG's `category` field — keeps
// the picker UI from hardcoding these strings a second time.
export const FUNCTION_CATEGORY_LABELS = {
  delays: 'Delays & Smoothing',
  'test-inputs': 'Test Inputs',
  logic: 'Logic & Comparison',
  randomness: 'Randomness',
  lookup: 'Lookup',
};

// UI-facing only (unlike FUNCTION_CATALOG, this does NOT drive the parser —
// comparison/logical operators are baked into the tokenizer/parser above;
// keep this list in sync with them by hand).
export const OPERATOR_CATALOG = [
  { symbol: '<',  label: '<',  description: 'Less than', category: 'comparison' },
  { symbol: '>',  label: '>',  description: 'Greater than', category: 'comparison' },
  { symbol: '<=', label: '<=', description: 'Less than or equal to', category: 'comparison' },
  { symbol: '>=', label: '>=', description: 'Greater than or equal to', category: 'comparison' },
  { symbol: '=',  label: '=',  description: 'Equal to', category: 'comparison' },
  { symbol: '<>', label: '<>', description: 'Not equal to', category: 'comparison' },
  { symbol: 'AND', label: 'AND', description: 'Logical AND — true if both sides are nonzero', category: 'logic' },
  { symbol: 'OR',  label: 'OR',  description: 'Logical OR — true if either side is nonzero', category: 'logic' },
  { symbol: 'NOT', label: 'NOT', description: 'Logical NOT — negate a condition', category: 'logic' },
];

// ── Parser ────────────────────────────────────────────────────────────────────
function createParser(tokens, variableNames) {
  let pos = 0;

  const peek  = () => tokens[pos];
  const next  = () => tokens[pos++];

  function expect(type) {
    const t = next();
    if (t.type !== type) throw new Error(`Expected '${type}' but got '${t.value || t.type}'`);
    return t;
  }

  // or = and { 'OR' and }
  function parseOr() {
    let left = parseAnd();
    while (peek().type === TT.IDENT && peek().value === 'OR') {
      next();
      left = { type: 'BinOp', op: 'OR', left, right: parseAnd() };
    }
    return left;
  }

  // and = not { 'AND' not }
  function parseAnd() {
    let left = parseNot();
    while (peek().type === TT.IDENT && peek().value === 'AND') {
      next();
      left = { type: 'BinOp', op: 'AND', left, right: parseNot() };
    }
    return left;
  }

  // not = 'NOT' not | comparison   (right-associative, allows "NOT NOT a")
  function parseNot() {
    if (peek().type === TT.IDENT && peek().value === 'NOT') {
      next();
      return { type: 'Not', operand: parseNot() };
    }
    return parseComparison();
  }

  // comparison = expression [ COMPARE expression ]  (non-chaining)
  function parseComparison() {
    const left = parseExpression();
    if (peek().type === TT.COMPARE) {
      const op = next().value;
      const right = parseExpression();
      return { type: 'BinOp', op, left, right };
    }
    return left;
  }

  // expression = term { ('+' | '-') term }
  function parseExpression() {
    let left = parseTerm();
    while (peek().type === TT.PLUS || peek().type === TT.MINUS) {
      const op = next().value;
      left = { type: 'BinOp', op, left, right: parseTerm() };
    }
    return left;
  }

  // term = factor { ('*' | '/') factor }
  function parseTerm() {
    let left = parsePower();
    while (peek().type === TT.STAR || peek().type === TT.SLASH) {
      const op = next().value;
      left = { type: 'BinOp', op, left, right: parsePower() };
    }
    return left;
  }

  // power = base { '^' power }  (right-associative)
  function parsePower() {
    const base = parseUnary();
    if (peek().type === TT.CARET) {
      next();
      return { type: 'BinOp', op: '^', left: base, right: parsePower() };
    }
    return base;
  }

  // unary = '-' unary | base
  function parseUnary() {
    if (peek().type === TT.MINUS) {
      next();
      return { type: 'Unary', op: '-', operand: parseUnary() };
    }
    return parseBase();
  }

  // base = number | '(' expr ')' | ident [ '(' arglist ')' ]
  function parseBase() {
    const t = peek();

    if (t.type === TT.NUM) {
      next();
      return { type: 'Num', value: t.value };
    }

    if (t.type === TT.LPAREN) {
      next();
      const expr = parseOr();
      expect(TT.RPAREN);
      return expr;
    }

    if (t.type === TT.IDENT) {
      next();
      const name = t.value;

      if (peek().type === TT.LPAREN) {
        // Function call
        if (!BUILTIN_FNS.has(name)) throw new Error(`Unknown function '${name}'`);
        next(); // consume '('
        const args = [];
        if (peek().type !== TT.RPAREN) {
          args.push(parseOr());
          while (peek().type === TT.COMMA) { next(); args.push(parseOr()); }
        }
        expect(TT.RPAREN);
        return { type: 'Call', name, args };
      }

      if (name !== 'TIME' && !variableNames.has(name)) {
        throw new Error(`Unknown variable '${name}'`);
      }

      // Indexed reference into a subscripted (array) variable: Var[Element]
      if (peek().type === TT.LBRACKET) {
        next(); // consume '['
        const idxTok = expect(TT.IDENT);
        expect(TT.RBRACKET);
        return { type: 'IndexedVar', name, index: idxTok.value };
      }

      // Variable or TIME
      return { type: 'Var', name };
    }

    throw new Error(`Unexpected token '${t.value || t.type}'`);
  }

  return { parseOr, getPos: () => pos };
}

// ── Public: parseEquation ─────────────────────────────────────────────────────
export function parseEquation(expression, variableNames = new Set()) {
  if (typeof expression !== 'string' || expression.trim() === '') {
    return { ok: false, error: 'Equation is empty' };
  }
  try {
    const tokens = tokenise(expression.trim());
    const parser = createParser(tokens, variableNames);
    const ast = parser.parseOr();
    const pos = parser.getPos();
    if (tokens[pos].type !== TT.EOF) {
      throw new Error(`Unexpected token '${tokens[pos].value}' after expression`);
    }
    return { ok: true, ast };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ── stochastic samplers (inlined to avoid circular deps) ──────────────────────
function sampleNormalInline(mean, sd, rng) {
  if (sd <= 0) return mean;
  let u1;
  do { u1 = rng(); } while (u1 === 0);
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + sd * z;
}

function sampleUniformInline(min, max, rng) {
  if (min >= max) throw new Error(`UNIFORM: min (${min}) must be < max (${max})`);
  return min + rng() * (max - min);
}

// ── Public: compileEquation ───────────────────────────────────────────────────
// Compiles an AST into a closure `(scope, rng) => value`, once. Pure/
// side-effect-free (does not touch evaluateEquation's cache below) — exposed
// separately for callers that want to compile explicitly rather than rely on
// evaluateEquation's lazy memoization.
export function compileEquation(ast) {
  return compileNode(ast);
}

function compileNode(node) {
  switch (node.type) {
    case 'Num': {
      const v = node.value;
      return () => v;
    }

    case 'Var': {
      const name = node.name;
      return (scope) => {
        const v = scope[name];
        if (v === undefined) throw new Error(`Variable '${name}' not found in scope`);
        return Number(v);
      };
    }

    case 'IndexedVar': {
      const { name, index } = node;
      return (scope) => {
        const arr = scope.__arrays?.[name];
        if (arr === undefined) throw new Error(`'${name}' is not a subscripted variable`);
        const v = arr[index];
        if (v === undefined) throw new Error(`'${name}[${index}]' — no such element '${index}'`);
        return Number(v);
      };
    }

    case 'Unary': {
      const operand = compileNode(node.operand);
      return (scope, rng) => -operand(scope, rng);
    }

    case 'Not': {
      const operand = compileNode(node.operand);
      return (scope, rng) => (operand(scope, rng) === 0 ? 1 : 0);
    }

    case 'BinOp': {
      const l = compileNode(node.left);
      const r = compileNode(node.right);
      switch (node.op) {
        case '+': return (scope, rng) => l(scope, rng) + r(scope, rng);
        case '-': return (scope, rng) => l(scope, rng) - r(scope, rng);
        case '*': return (scope, rng) => l(scope, rng) * r(scope, rng);
        case '/': return (scope, rng) => {
          const lv = l(scope, rng), rv = r(scope, rng);
          if (rv === 0) throw new Error('Division by zero');
          return lv / rv;
        };
        case '^': return (scope, rng) => Math.pow(l(scope, rng), r(scope, rng));
        case '<': return (scope, rng) => (l(scope, rng) < r(scope, rng) ? 1 : 0);
        case '>': return (scope, rng) => (l(scope, rng) > r(scope, rng) ? 1 : 0);
        case '<=': return (scope, rng) => (l(scope, rng) <= r(scope, rng) ? 1 : 0);
        case '>=': return (scope, rng) => (l(scope, rng) >= r(scope, rng) ? 1 : 0);
        case '=': return (scope, rng) => (l(scope, rng) === r(scope, rng) ? 1 : 0);
        case '<>': return (scope, rng) => (l(scope, rng) !== r(scope, rng) ? 1 : 0);
        case 'AND': return (scope, rng) => (l(scope, rng) !== 0 && r(scope, rng) !== 0 ? 1 : 0);
        case 'OR': return (scope, rng) => (l(scope, rng) !== 0 || r(scope, rng) !== 0 ? 1 : 0);
        default: throw new Error(`Unknown operator '${node.op}'`);
      }
    }

    case 'Call':
      return compileCall(node);

    default:
      throw new Error(`Unknown AST node type '${node.type}'`);
  }
}

function compileCall(node) {
  const { name, args } = node;

  if (DELAY_FNS.has(name)) {
    // Return sentinel — integrator routes to delay registry. Each arg gets
    // its own try/catch, defaulting to 0 on error, same as before.
    const compiledArgs = args.map(compileNode);
    return (scope, rng) => {
      const evArgs = compiledArgs.map(fn => { try { return fn(scope, rng); } catch (_) { return 0; } });
      return { __delayRef: true, fnName: name, args: evArgs };
    };
  }

  if (name === 'LOOKUP') {
    // LOOKUP(tableName, x) — first arg is a Var node naming a table
    // function, NOT a generic expression (evaluating it normally would
    // read the table function's pre-computed scalar from scope). This check
    // is structural (AST shape, not scope-dependent) so it throws once here
    // rather than inside the returned closure — which means a bad LOOKUP
    // never gets a compiled-closure cache entry in evaluateEquation() below
    // and re-throws from this same compile step on every call. That's
    // intentional (it's an error path, not a hot path), not an oversight.
    if (!args[0] || args[0].type !== 'Var') {
      throw new Error('LOOKUP: first argument must be a table function name (not an expression).');
    }
    const tfName = args[0].name;
    const xFn = compileNode(args[1]);
    return (scope, rng) => {
      const tf = scope.__tableFunctions?.[tfName];
      if (!tf) throw new Error(`LOOKUP: unknown table function '${tfName}'.`);
      return interpolateTable(tf, xFn(scope, rng));
    };
  }

  // Every other builtin evaluates ALL its arguments, unconditionally, in
  // left-to-right order, on every call — even the branch it won't use (e.g.
  // IF_THEN_ELSE evaluates both "then" and "else"). This must not change:
  // an unevaluated branch could contain a DELAY_FN call (needs to register
  // with the delay registry every step regardless of which branch "wins")
  // or a NORMAL/UNIFORM draw (skipping it would desync the RNG call
  // sequence seeded reproducibility depends on — see BM-9/determinism.test.js).
  const compiledArgs = args.map(compileNode);
  switch (name) {
    case 'MAX': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng);
      return Math.max(a0, a1);
    };
    case 'MIN': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng);
      return Math.min(a0, a1);
    };
    case 'ABS': return (scope, rng) => Math.abs(compiledArgs[0](scope, rng));
    case 'IF_THEN_ELSE': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng), a2 = compiledArgs[2](scope, rng);
      return a0 !== 0 ? a1 : a2;
    };
    case 'STEP': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng);
      const TIME = scope.TIME ?? 0;
      return TIME >= a1 ? a0 : 0;
    };
    case 'RAMP': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng);
      const TIME = scope.TIME ?? 0;
      return TIME >= a1 ? a0 * (TIME - a1) : 0;
    };
    case 'PULSE': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng), a2 = compiledArgs[2](scope, rng);
      const TIME = scope.TIME ?? 0;
      return (TIME >= a1 && TIME < a1 + a2) ? a0 : 0;
    };
    case 'NORMAL': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng);
      return rng ? sampleNormalInline(a0, a1, rng) : a0;
    };
    case 'UNIFORM': return (scope, rng) => {
      const a0 = compiledArgs[0](scope, rng), a1 = compiledArgs[1](scope, rng);
      return rng ? sampleUniformInline(a0, a1, rng) : (a0 + a1) / 2;
    };
    default:
      throw new Error(`Unknown function '${name}'`);
  }
}

// ── Public: evaluateEquation ──────────────────────────────────────────────────
// Memoizes compileEquation(ast) per ast object identity. integrator.js parses
// each stock/flow/aux equation into ONE ast before the step loop and reuses
// that same object every step/sub-step (and, for subscripted apply-to-all
// variables, once per array element too) — so this compiles once per
// equation per run, and every subsequent call hits the cached closure. A
// WeakMap keys on object identity, so entries are garbage-collected
// automatically once a run's ASTs go out of scope — no manual invalidation.
// Because runModel() always parses fresh AST objects per run, there is no
// cross-run cache reuse — a batch/Monte-Carlo sweep recompiles every
// equation at the start of every run in the sweep, same isolation as
// re-parsing already provides today.
const compiledCache = new WeakMap();
export function evaluateEquation(ast, scope = {}, rng = null) {
  let fn = compiledCache.get(ast);
  if (!fn) {
    fn = compileEquation(ast);
    compiledCache.set(ast, fn);
  }
  return fn(scope, rng);
}

// ── Helper: variable names referenced in an AST ───────────────────────────────
export function getReferencedVariables(ast) {
  const refs = new Set();
  function walk(node) {
    if (!node) return;
    if (node.type === 'Var' || node.type === 'IndexedVar') refs.add(node.name);
    if (node.left) walk(node.left);
    if (node.right) walk(node.right);
    if (node.operand) walk(node.operand);
    if (node.args) node.args.forEach(walk);
  }
  walk(ast);
  return refs;
}

// ── Helper: delay time constants (numeric literals as second arg) ──────────────
export function getDelayTimeConstants(ast) {
  const constants = [];
  function walk(node) {
    if (!node) return;
    if (node.type === 'Call' && DELAY_FNS.has(node.name) && node.args[1]?.type === 'Num') {
      constants.push(node.args[1].value);
    }
    if (node.left) walk(node.left);
    if (node.right) walk(node.right);
    if (node.operand) walk(node.operand);
    if (node.args) node.args.forEach(walk);
  }
  walk(ast);
  return constants;
}
