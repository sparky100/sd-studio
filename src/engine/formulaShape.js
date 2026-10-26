// Formula shape — "is this formula built out of blocks a reader can hold?"
//
// The companion to formulaOutline.js's "is this formula long?" (formulaSize /
// overBudget). They answer different questions, deliberately:
//
//   - length: how many variables are in it. A 20-term sum is long.
//   - shape:  how deeply calculation blocks nest inside one another. A 20-term
//             sum is ONE block and reads fine; a five-variable formula four
//             blocks deep does not.
//
// `formulaSize.depth` cannot answer the second question: it is AST height, so
// `a + b + c + …` scores one "level" per term and a flat sum of 20 looks 20
// deep. The outline tree (buildFormulaOutline) already groups an associative
// chain into a single block, which is what a reader sees — so shape is measured
// there, and the budget below is about nesting, not size.
//
// Two findings, both advisory, both from the formula text the engine already
// parses:
//
//   - shapeFindings        a formula that nests deeper than the budget
//   - thinVariableFindings an auxiliary that only renames another variable
//
// Plus descriptionCoverage, for the "how much of this model is described?"
// count. None of it is stored in the model, and nothing is split automatically:
// naming a part creates a real variable, which is the author's decision.
//
// Pure module: no DOM, no React, no model mutation.

import { parseEquation } from './equations.js';
import { buildFormulaOutline, allVariableNames } from './formulaOutline.js';
import { labelFor } from '../shared/nodeLabels.js';

// Blocks within blocks. Three is the level at which a formula still reads as
// "this over that"; four is where a reader starts holding intermediate values
// in their head instead of reading them.
export const SHAPE_BUDGET = 3;

const VARIABLE_LISTS = ['stocks', 'flows', 'auxiliaries', 'constants'];

// The variable kinds whose formula is a calculated expression, with the model
// key that holds them. (Not `kind + 's'`: "auxiliarys" is not a key, and a
// silent miss is exactly the kind of gap this feature exists to catch.)
const FORMULA_KINDS = [
  { kind: 'auxiliary', key: 'auxiliaries' },
  { kind: 'flow', key: 'flows' },
];

// ── Outline measurement ──────────────────────────────────────────────────────
//
// Only operators a reader has to evaluate in stages count as a level: a sum, a
// product, a power, an if/else, the either/or idiom. Two kinds are transparent:
//
//   - a function call (`MAX(0, …)`, `SMOOTH(…)`, `LOOKUP(…)`) wraps a value
//     rather than nesting one — `MAX(0, demand + gap/time)` is the canonical SD
//     clamp and reads as one line; counting the call made that read four levels
//     deep;
//   - a unary minus changes a sign, not the structure.
const STRUCTURAL_KINDS = new Set(['sum', 'product', 'power', 'if', 'eitherOr']);

// How many structural blocks deep this subtree goes.
function blockDepth(node) {
  if (!node || !node.children || node.children.length === 0) return 0;
  let inner = 0;
  for (const child of node.children) {
    const d = blockDepth(child);
    if (d > inner) inner = d;
  }
  return STRUCTURAL_KINDS.has(node.kind) ? inner + 1 : inner;
}

function referenceCount(node) {
  if (!node) return 0;
  if (node.kind === 'variable') return 1;
  let n = 0;
  for (const child of node.children || []) n += referenceCount(child);
  return n;
}

// A quoted block has to stay short enough to read inside a sentence.
function quote(text, limit = 56) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1)}…`;
}

/**
 * The block worth naming: the non-root block with the deepest subtree, and
 * among equals the one with the most variables in it.
 *
 * Not the root (quoting the whole formula back at the author is not advice),
 * and not merely the innermost atom (`d * e` barely shortens anything). The
 * deepest substantial sub-block is the one whose extraction flattens the
 * formula most: `(a + b) * (c + d * (e + f))` reports `c + d * (e + f)`, and
 * pulling that out leaves `(a + b) * new_name`.
 *
 * Note what "deep" means here: the outline treats a chain of `*` and `/` as a
 * single product block, so `a / b / c` is one level, not three. What counts is
 * a sum nested in a product nested in a sum — an alternation a reader has to
 * evaluate in stages.
 */
function blockToName(root) {
  let best = null;
  function walk(node) {
    if (!node || !node.children || node.children.length === 0) return;
    if (node !== root && STRUCTURAL_KINDS.has(node.kind)) {
      const candidate = { node, depth: blockDepth(node), references: referenceCount(node) };
      if (!best
        || candidate.depth > best.depth
        || (candidate.depth === best.depth && candidate.references > best.references)) {
        best = candidate;
      }
    }
    for (const child of node.children) walk(child);
  }
  walk(root);
  return best;
}

function equationFieldOf(kind) {
  // Stock initial conditions are constants in practice; a deep formula there
  // is not the shape problem this module is for.
  return kind === 'flow' || kind === 'auxiliary' ? 'equation' : null;
}

function variableNameSet(model) {
  const names = allVariableNames(model);
  return names instanceof Set ? names : new Set();
}

// ── Findings ────────────────────────────────────────────────────────────────

/**
 * Formulas that nest deeper than SHAPE_BUDGET, one finding per variable.
 *
 * A formula that will not parse is skipped, not reported: the validator owns
 * parse errors (E2/E3), and repeating them here would be a second, differently
 * worded copy of the same problem.
 */
export function shapeFindings(model) {
  const names = variableNameSet(model);
  const findings = [];
  for (const { kind, key } of FORMULA_KINDS) {
    const field = equationFieldOf(kind);
    for (const variable of model?.[key] || []) {
      if (!variable || !variable.id) continue;
      const text = variable[field];
      if (typeof text !== 'string' || text.trim() === '') continue;
      const parsed = parseEquation(text, names);
      if (!parsed.ok) continue;

      const outline = buildFormulaOutline(parsed.ast);
      const depth = blockDepth(outline);
      if (depth <= SHAPE_BUDGET) continue;

      const block = blockToName(outline);
      const blockText = block ? block.node.fullText : outline.fullText;
      const references = block ? block.references : referenceCount(outline);
      const sentence = `nests ${depth} levels deep — "${quote(blockText)}" could be its own variable.`;
      findings.push({
        id: `readable:shape:${variable.id}`,
        dimension: 'readable',
        severity: 'advisory',
        scope: { variableId: variable.id, variableName: variable.name, kind, field },
        message: `${variable.name} ${sentence}`,
        variables: [variable.id],
        detail: { depth, budget: SHAPE_BUDGET, blockText, references, sentence },
        fix: 'name-part',
      });
    }
  }
  return findings.sort((a, b) => b.detail.depth - a.detail.depth || a.scope.variableName.localeCompare(b.scope.variableName));
}

/**
 * Auxiliaries that only rename something else.
 *
 * Deliberately narrow: the equation must be a single name, nothing else. A
 * one-operator formula (`margin = price - cost`) is a calculation and is not
 * a rename, even though it is short.
 *
 * Two exclusions:
 *   - declared input ports (`port: "in"`), which are renames by design — they
 *     exist so an equation can read a boundary value through a named port;
 *   - a described alias, because a description is the author saying what the
 *     concept is, and an alias that names a concept is not noise.
 */
export function thinVariableFindings(model) {
  const names = variableNameSet(model);
  const findings = [];
  for (const variable of model?.auxiliaries || []) {
    if (!variable || !variable.id || variable.port === 'in') continue;
    const text = variable.equation;
    if (typeof text !== 'string' || text.trim() === '') continue;
    if (typeof variable.description === 'string' && variable.description.trim() !== '') continue;

    const parsed = parseEquation(text, names);
    if (!parsed.ok) continue;
    const target = parsed.ast.type === 'Var' ? parsed.ast.name
      : parsed.ast.type === 'IndexedVar' ? `${parsed.ast.name}[${(parsed.ast.indices || []).join(', ')}]`
        : null;
    if (!target) continue;

    const sentence = `only restates '${target}' — it adds nothing of its own.`;
    findings.push({
      id: `readable:thin:${variable.id}`,
      dimension: 'readable',
      severity: 'advisory',
      scope: { variableId: variable.id, variableName: variable.name, kind: 'auxiliary', field: 'equation' },
      message: `${variable.name} ${sentence}`,
      variables: [variable.id],
      detail: { target, sentence },
      fix: 'inline',
    });
  }
  return findings;
}

/**
 * How much of the model says what its variables are. Counts every stock, flow,
 * auxiliary and constant; `undescribed` holds the names, in model order, for a
 * panel that wants to show a few.
 */
export function descriptionCoverage(model) {
  const undescribed = [];
  let total = 0;
  for (const key of VARIABLE_LISTS) {
    for (const variable of model?.[key] || []) {
      if (!variable || !variable.name) continue;
      total++;
      if (typeof variable.description !== 'string' || variable.description.trim() === '') {
        undescribed.push(variable.name);
      }
    }
  }
  return { total, described: total - undescribed.length, undescribed };
}

/**
 * Everything the Readable dimension has to say about a model, in one call.
 * The Design panel and the assessor both consume this rather than re-deriving.
 */
export function readabilityFindings(model) {
  return {
    findings: [...shapeFindings(model), ...thinVariableFindings(model)],
    coverage: descriptionCoverage(model),
  };
}

/**
 * A finding as a validator warning: the same sentence, prefixed the way every
 * other warning is (`<kind label> '<name>': …`).
 *
 * One source of wording. The panel shows `finding.message`, the validator shows
 * this, and they cannot drift; the kind label comes from nodeLabels so a
 * warning reads "Calculated 'unit_rate'" the same way W3 does.
 */
export function findingWarning(finding) {
  return `${labelFor(finding.scope.kind)} '${finding.scope.variableName}': ${finding.detail.sentence}`;
}
