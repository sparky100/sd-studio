// Formula outline — a formula read as a STRUCTURE, not a string.
//
// Plan A of the "make a long formula usable" work: a reading layer only.
// Nothing here is stored in the model, nothing is written, and no variable
// is created. The equation stays exactly as the author typed it; this module
// just says what shape it has, so a 900-character line can be read a block at
// a time.
//
// Three findings, all from the AST the engine's own parser already returns:
//
//   - buildFormulaOutline  the formula as nested blocks (sums, products,
//                          if/else, function calls), each with a one-line
//                          rendering and its parts underneath.
//   - formulaSize          how big it is, for the "this is long" nudge.
//   - findRepeatedParts    subexpressions that appear more than once — the
//                          thing a reader most needs to know and can least
//                          easily check by eye (the same segment mix used as
//                          both a multiplier and a denominator, say).
//
// **Why a reading layer, not an automatic split.** Formula length and
// element count are the same budget: a model with hundreds of variables
// stays manageable partly BECAUSE one formula is long. Splitting is the
// author's decision (a named part becomes a real variable, chartable and
// reusable, and adds an element); this module never makes it for them.
//
// **Parentheses do not survive parsing.** `a - (b + c)` and `a - b - c` are
// the same AST, so the outline flattens them into the same three signed
// terms. That is arithmetically exact — the outline never claims a grouping
// the engine does not have — but it does mean a deliberate bracket is not
// echoed back. A reader who needs the exact text has the text.
//
// Pure module: no DOM, no model, no React.

import { parseEquation, BARE_IDENT_RE } from './equations.js';

// The size above which a formula gets the "long" nudge. A warning, never a
// block: the supplier model this was built for legitimately needs more than
// this in one place, and refusing it would refuse to save a model that
// already exists.
//
// Length and shape are different questions. This is length (and `depth` here is
// AST height, so a flat sum of 20 terms scores 20). "Does this formula nest
// blocks inside blocks?" is formulaShape.js, measured on the outline tree.
export const FORMULA_BUDGET = { references: 8, depth: 3 };

// How deep the outline tree is built. Deeper than anything rendered by
// default; a guard against a pathological formula, not a display choice.
export const MAX_OUTLINE_DEPTH = 12;

// A repeated part is only marked when it is substantial enough to be worth
// noticing: `x * y` appearing twice is not news, the five-term segment mix
// appearing twice is.
export const REPEAT_MIN_NODES = 5;
export const MAX_REPEAT_MARKS = 3;

const SHORT_TEXT_LIMIT = 72;

// ── Names ────────────────────────────────────────────────────────────────────

// A name as it appears in an equation: bare where allowed, quoted otherwise.
export function displayName(name) {
  return BARE_IDENT_RE.test(name) ? name : `"${name}"`;
}

// The names an equation may reference, cached per model object. The model is
// replaced (never mutated) on edit — the codebase's contract — so caching on
// identity is sound, and a hover must not rebuild this index.
const NAMES_CACHE = new WeakMap();

export function allVariableNames(model) {
  if (!model) return new Set();
  const cached = NAMES_CACHE.get(model);
  if (cached) return cached;
  const names = new Set();
  for (const list of [model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions]) {
    for (const v of list || []) if (v && v.name) names.add(v.name);
  }
  names.add('TIME');
  if (model.experimentDefaults?.startDate) names.add('DATE');
  NAMES_CACHE.set(model, names);
  return names;
}

// ── Size ─────────────────────────────────────────────────────────────────────

export function formulaSize(ast) {
  const size = { references: 0, distinctReferences: 0, operators: 0, functions: 0, depth: 0, nodes: 0 };
  const names = new Set();
  function walk(node, level) {
    if (!node) return;
    size.nodes++;
    if (level > size.depth) size.depth = level;
    switch (node.type) {
      case 'Var':
      case 'IndexedVar':
        size.references++;
        names.add(node.name);
        return;
      case 'Num':
        return;
      case 'Unary':
      case 'Not':
        size.operators++;
        walk(node.operand, level + 1);
        return;
      case 'BinOp':
        size.operators++;
        walk(node.left, level + 1);
        walk(node.right, level + 1);
        return;
      case 'Call':
        size.functions++;
        for (const arg of node.args || []) walk(arg, level + 1);
        return;
      default:
        return;
    }
  }
  walk(ast, 1);
  size.distinctReferences = names.size;
  return size;
}

export function overBudget(size, budget = FORMULA_BUDGET) {
  const reasons = [];
  if (!size) return { over: false, reasons };
  if (size.references > budget.references) reasons.push(`${size.references} variables`);
  if (size.depth > budget.depth) reasons.push(`${size.depth} levels deep`);
  return { over: reasons.length > 0, reasons };
}

export function sizeWords(size) {
  if (!size) return '';
  const parts = [
    `${size.references} variable${size.references === 1 ? '' : 's'}`,
    `${size.operators} operator${size.operators === 1 ? '' : 's'}`,
  ];
  if (size.functions > 0) parts.push(`${size.functions} function call${size.functions === 1 ? '' : 's'}`);
  parts.push(`${size.depth} level${size.depth === 1 ? '' : 's'} deep`);
  return parts.join(' · ');
}

// ── Structural keys ──────────────────────────────────────────────────────────

// A canonical string for a subtree: two subexpressions have the same key
// exactly when they are the same expression (ignoring nothing but
function indexText(node) {
  return (node.indices || []).map((value, i) => (node.marked?.[i] ? `${value}!` : value)).join(', ');
}

// whitespace, which the parser already discarded).
function keyOf(node) {
  if (!node) return '';
  switch (node.type) {
    case 'Var': return `v:${node.name}`;
    case 'IndexedVar': return `v:${node.name}[${indexText(node)}]`;
    case 'Num': return `n:${node.value}`;
    case 'Unary': return `u(${keyOf(node.operand)})`;
    case 'Not': return `not(${keyOf(node.operand)})`;
    case 'BinOp': return `(${keyOf(node.left)}${node.op}${keyOf(node.right)})`;
    case 'Call': return `${node.name}(${(node.args || []).map(keyOf).join(',')})`;
    default: return '?';
  }
}

function subtreeNodes(node) {
  if (!node) return 0;
  switch (node.type) {
    case 'Unary':
    case 'Not': return 1 + subtreeNodes(node.operand);
    case 'BinOp': return 1 + subtreeNodes(node.left) + subtreeNodes(node.right);
    case 'Call': return 1 + (node.args || []).reduce((n, a) => n + subtreeNodes(a), 0);
    default: return 1;
  }
}

// ── One-line renderings ──────────────────────────────────────────────────────

function formatNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return String(value);
  return String(value);
}

const PRECEDENCE = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 };

function precedenceOf(node) {
  if (!node) return 5;
  if (node.type === 'BinOp') return PRECEDENCE[node.op] || 1;
  if (node.type === 'Unary' || node.type === 'Not') return 4;
  return 5;
}

// A child is parenthesised when leaving it bare would change what the line
// means — a sum inside a product, or a subtraction/division on the right of
// its own operator. Without this the one-line rendering reads as a different
// formula from the one that runs (`a + b * c` for `(a + b) * c`).
function childText(node, parentPrec, parentOp, side) {
  const text = renderShort(node);
  const prec = precedenceOf(node);
  const needs = prec < parentPrec
    || (prec === parentPrec && side === 'right' && (parentOp === '-' || parentOp === '/'));
  return needs ? `(${text})` : text;
}

function renderShort(node) {
  if (!node) return '';
  switch (node.type) {
    case 'Var': return displayName(node.name);
    case 'IndexedVar': return `${displayName(node.name)}[${indexText(node)}]`;
    case 'Num': return formatNumber(node.value);
    case 'Unary': return `${node.op === '-' ? '-' : `${node.op} `}${childText(node.operand, 4, node.op, 'right')}`;
    case 'Not': return `NOT ${renderShort(node.operand)}`;
    case 'BinOp': {
      const prec = PRECEDENCE[node.op] || 1;
      return `${childText(node.left, prec, node.op, 'left')} ${node.op} ${childText(node.right, prec, node.op, 'right')}`;
    }
    case 'Call': return `${node.name}(${(node.args || []).map(renderShort).join(', ')})`;
    default: return '?';
  }
}

function shorten(text, limit = SHORT_TEXT_LIMIT) {
  if (typeof text !== 'string') return '';
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1)}…`;
}

// ── Repeat detection ─────────────────────────────────────────────────────────

const REPEAT_LETTERS = 'ABCDEFGH';

/**
 * Subexpressions that appear more than once, as `{ marks, list }`.
 *
 * `marks` is a Map from structural key → { letter, count }, for the outline
 * to badge both copies; `list` is the same information in display order, for
 * a one-line summary above the outline ("A — sum of 5 terms, twice").
 */
export function findRepeatedParts(ast) {
  const counts = new Map();
  (function walk(node) {
    if (!node) return;
    const key = keyOf(node);
    const existing = counts.get(key);
    if (existing) existing.count++;
    else counts.set(key, { key, count: 1, node });
    switch (node.type) {
      case 'Unary':
      case 'Not': walk(node.operand); break;
      case 'BinOp': walk(node.left); walk(node.right); break;
      case 'Call': for (const a of node.args || []) walk(a); break;
      default: break;
    }
  })(ast);

  const repeated = [...counts.values()]
    .filter(e => e.count > 1)
    .map(e => ({ ...e, nodes: subtreeNodes(e.node), size: formulaSize(e.node) }))
    .filter(e => e.nodes >= REPEAT_MIN_NODES && e.size.references >= 2)
    .sort((a, b) => b.nodes - a.nodes || b.count - a.count)
    .slice(0, MAX_REPEAT_MARKS);

  const marks = new Map();
  const list = repeated.map((e, i) => {
    const letter = REPEAT_LETTERS[i] || String(i + 1);
    marks.set(e.key, { letter, count: e.count });
    return { letter, count: e.count, text: shorten(renderShort(e.node), 48), nodes: e.nodes };
  });
  return { marks, list };
}

// ── The outline ──────────────────────────────────────────────────────────────

function flipSign(sign) {
  return sign === '-' ? '+' : '-';
}

// `a + b - c + d` → four terms with their signs. Left-associative parsing
// means a subtraction on the right flips every sign beneath it, which is what
// makes `a - (b + c)` read as `a - b - c`.
function additiveTerms(node, sign, out) {
  if (node.type === 'BinOp' && (node.op === '+' || node.op === '-')) {
    additiveTerms(node.left, sign, out);
    additiveTerms(node.right, node.op === '-' ? flipSign(sign) : sign, out);
    return;
  }
  out.push({ node, sign });
}

// `a * b / c` → three factors, the last divided. A division's right side is
// one factor unless it is itself a product (`a / (b * c)` is `a ÷ b ÷ c`);
// a nested division stays a single factor, because `a / (b / c)` is NOT
// `a ÷ b ÷ c` and the outline must not say something the formula doesn't.
function productParts(node, inverted, out) {
  if (node.type === 'BinOp' && node.op === '*') {
    productParts(node.left, inverted, out);
    productParts(node.right, inverted, out);
    return;
  }
  if (node.type === 'BinOp' && node.op === '/' && !inverted) {
    productParts(node.left, false, out);
    if (node.right.type === 'BinOp' && node.right.op === '*') {
      productParts(node.right, true, out);
    } else {
      out.push({ node: node.right, op: '÷' });
    }
    return;
  }
  if (node.type === 'BinOp' && node.op === '/' && inverted) {
    out.push({ node, op: '÷' });
    return;
  }
  out.push({ node, op: inverted ? '÷' : '×' });
}

// The top-level multiplicative factors of a term — enough to spot the
// `flag × A + (1 - flag) × B` idiom without pretending to understand more.
function topFactors(node) {
  if (node.type === 'BinOp' && (node.op === '*' || node.op === '/')) {
    return [...topFactors(node.left), ...topFactors(node.right)];
  }
  return [node];
}

function flagNames(term) {
  return topFactors(term).filter(n => n.type === 'Var').map(n => n.name);
}

function complementBeanNames(term) {
  return topFactors(term)
    .map(n => (n.type === 'BinOp' && n.op === '-' && n.left.type === 'Num' &&
      Number(n.left.value) === 1 && n.right.type === 'Var') ? n.right.name : null)
    .filter(Boolean);
}

// `capped_flag * X + (1 - capped_flag) * Y` is an if/else written as
// arithmetic. Naming it costs nothing and is the difference between an
// expression a reader decodes and one they recognise.
//
// The flag is not necessarily the first factor of a term — `blend * flag * X`
// is as common as `flag * X` — so the pair is matched across every plain name
// on one side and every `(1 - name)` on the other.
function detectEitherOr(terms) {
  if (terms.length !== 2) return null;
  const first = terms[0].node;
  const second = terms[1].node;
  const secondComplements = new Set(complementBeanNames(second));
  for (const name of flagNames(first)) if (secondComplements.has(name)) return name;
  const firstComplements = new Set(complementBeanNames(first));
  for (const name of flagNames(second)) if (firstComplements.has(name)) return name;
  return null;
}

function baseNode(ast, marks) {
  const key = keyOf(ast);
  return {
    key,
    kind: 'opaque',
    label: '',
    text: shorten(renderShort(ast)),
    fullText: renderShort(ast),
    name: null,
    type: null,
    element: null,
    sign: null,
    op: null,
    branch: null,
    mark: (marks && marks.get(key)) || null,
    truncated: false,
    children: [],
  };
}

function blockFor(ast, depth, maxDepth, marks) {
  const node = baseNode(ast, marks);
  if (!ast) return node;
  if (depth > maxDepth) {
    node.truncated = true;
    return node;
  }

  if (ast.type === 'Var' || ast.type === 'IndexedVar') {
    node.kind = 'variable';
    node.name = ast.name;
    node.type = 'variable';
    node.element = ast.type === 'IndexedVar' ? indexText(ast) : null;
    node.text = ast.type === 'IndexedVar'
      ? `${displayName(ast.name)}[${indexText(ast)}]`
      : displayName(ast.name);
    return node;
  }

  if (ast.type === 'Num') {
    node.kind = 'constant';
    node.text = formatNumber(ast.value);
    return node;
  }

  if (ast.type === 'Unary' || ast.type === 'Not') {
    node.kind = 'unary';
    node.label = ast.type === 'Not' ? 'not' : 'negated';
    node.children = [blockFor(ast.operand, depth + 1, maxDepth, marks)];
    return node;
  }

  if (ast.type === 'BinOp' && (ast.op === '+' || ast.op === '-')) {
    const terms = [];
    additiveTerms(ast, '+', terms);
    if (terms.length === 1) return blockFor(terms[0].node, depth, maxDepth, marks);
    const eitherOr = detectEitherOr(terms);
    node.kind = eitherOr ? 'eitherOr' : 'sum';
    node.label = eitherOr
      ? `either/or on ${displayName(eitherOr)}`
      : `sum of ${terms.length} terms`;
    node.children = terms.map(({ node: childAst, sign }, i) => {
      const child = blockFor(childAst, depth + 1, maxDepth, marks);
      child.sign = sign;
      if (eitherOr) child.branch = i === 0 ? `if ${displayName(eitherOr)}` : 'otherwise';
      return child;
    });
    return node;
  }

  if (ast.type === 'BinOp' && (ast.op === '*' || ast.op === '/')) {
    const parts = [];
    productParts(ast, false, parts);
    if (parts.length === 1) return blockFor(parts[0].node, depth, maxDepth, marks);
    node.kind = 'product';
    node.label = `product of ${parts.length} factors`;
    node.children = parts.map(({ node: childAst, op }) => {
      const child = blockFor(childAst, depth + 1, maxDepth, marks);
      child.op = op;
      return child;
    });
    return node;
  }

  if (ast.type === 'BinOp' && ast.op === '^') {
    node.kind = 'power';
    node.label = 'power';
    const left = blockFor(ast.left, depth + 1, maxDepth, marks);
    const right = blockFor(ast.right, depth + 1, maxDepth, marks);
    left.op = 'base';
    right.op = 'exponent';
    node.children = [left, right];
    return node;
  }

  if (ast.type === 'Call') {
    const args = ast.args || [];
    if (ast.name === 'IF_THEN_ELSE' && args.length === 3) {
      node.kind = 'if';
      node.label = 'if / else';
      const condition = blockFor(args[0], depth + 1, maxDepth, marks);
      const then = blockFor(args[1], depth + 1, maxDepth, marks);
      const otherwise = blockFor(args[2], depth + 1, maxDepth, marks);
      condition.op = 'if';
      then.op = 'then';
      otherwise.op = 'else';
      node.children = [condition, then, otherwise];
      return node;
    }
    node.kind = 'call';
    node.label = ast.name;
    node.children = args.map((arg, i) => {
      const child = blockFor(arg, depth + 1, maxDepth, marks);
      if (ast.name === 'LOOKUP' && i === 0) child.op = 'table';
      return child;
    });
    return node;
  }

  return node;
}

export function buildFormulaOutline(ast, options = {}) {
  const marks = options.marks || null;
  const maxDepth = options.maxDepth ?? MAX_OUTLINE_DEPTH;
  return blockFor(ast, 1, maxDepth, marks);
}

/**
 * Everything the reading view needs, from the formula TEXT: the outline, its
 * size, the budget verdict, and the repeated parts. A formula that does not
 * parse returns its reason rather than an empty tree (an empty outline would
 * read as "this formula has no parts", which is a different thing).
 */
export function outlineForFormula(text, variableNames = new Set(), options = {}) {
  const parsed = parseEquation(text || '', variableNames);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, outline: null, size: null, repeats: [], budget: { over: false, reasons: [] } };
  }
  const size = formulaSize(parsed.ast);
  const repeats = options.repeats === false ? { marks: null, list: [] } : findRepeatedParts(parsed.ast);
  const outline = buildFormulaOutline(parsed.ast, { maxDepth: options.maxDepth, marks: repeats.marks });
  return {
    ok: true,
    error: null,
    outline,
    size,
    repeats: repeats.list,
    budget: overBudget(size, options.budget),
  };
}

// ── Indented text ────────────────────────────────────────────────────────────

/**
 * The same outline as indented plain text, for surfaces that cannot hover:
 * model documentation (HTML and Markdown), the print/PDF report, and an
 * assistant reading a model. No new analysis — the same tree, rendered.
 */
export function outlineToText(outline, options = {}) {
  const indent = options.indent ?? '  ';
  const lines = [];
  function walk(node, level) {
    if (!node) return;
    const prefix = indent.repeat(level);
    const marker = node.branch ? `${node.branch}: ` : node.op ? `${node.op} ` : node.sign ? `${node.sign} ` : '';
    const badge = node.mark ? ` [${node.mark.letter}]` : '';
    const name = node.kind === 'variable' || node.kind === 'constant' ? node.text : (node.label || node.text);
    const detail = node.kind === 'variable' || node.kind === 'constant' ? '' : ` — ${shorten(node.fullText || node.text, 120)}`;
    lines.push(`${prefix}${marker}${name}${detail}${badge}`);
    for (const child of node.children || []) walk(child, level + 1);
  }
  walk(outline, 0);
  return lines.join('\n');
}
