// Deterministic equation-pattern templates for common System Dynamics forms.
// Pure advisory helpers — the user always confirms before anything is inserted.
// See docs/decisions/ADR-019-equation-templates.md (to be written).

import { BARE_IDENT_RE } from './equations.js';
import { getSubscripts, hasSubscripts, subscriptsEqualOrdered } from './subscriptUtils.js';

export const EQUATION_PATTERNS = [
  {
    id: 'proportional-growth',
    label: 'Proportional growth/decay',
    description: 'rate × existing quantity',
    appliesTo: ['flow', 'auxiliary', 'stock-initial'],
    template: '{rate} * {quantity}',
    slots: [
      { key: 'rate', label: 'Rate', kinds: ['constant', 'auxiliary', 'flow'] },
      { key: 'quantity', label: 'Quantity', kinds: ['stock', 'auxiliary', 'flow'] },
    ],
  },
  {
    id: 'net-flow',
    label: 'Net flow',
    description: 'inflow − outflow',
    appliesTo: ['flow'],
    template: '{inflow} - {outflow}',
    slots: [
      { key: 'inflow', label: 'Inflow', kinds: ['flow', 'auxiliary', 'constant'] },
      { key: 'outflow', label: 'Outflow', kinds: ['flow', 'auxiliary', 'constant'] },
    ],
  },
  {
    id: 'logistic-growth',
    label: 'Logistic growth',
    description: 'rate × X × (1 − X / capacity)',
    appliesTo: ['flow', 'auxiliary'],
    template: '{rate} * {stock} * (1 - {stock} / {capacity})',
    slots: [
      { key: 'rate', label: 'Growth rate', kinds: ['constant', 'auxiliary'] },
      { key: 'stock', label: 'Stock', kinds: ['stock'] },
      { key: 'capacity', label: 'Carrying capacity', kinds: ['constant', 'auxiliary', 'stock'] },
    ],
  },
  {
    id: 'gap-closure',
    label: 'Gap closure / adjustment',
    description: '(target − current) / adjustment time',
    appliesTo: ['flow', 'auxiliary'],
    template: '({target} - {current}) / {adjustment_time}',
    slots: [
      { key: 'target', label: 'Target', kinds: ['constant', 'auxiliary', 'stock'] },
      { key: 'current', label: 'Current', kinds: ['stock', 'auxiliary'] },
      { key: 'adjustment_time', label: 'Adjustment time', kinds: ['constant', 'auxiliary'] },
    ],
  },
  {
    id: 'ratio',
    label: 'Ratio / conversion',
    description: 'a ÷ b',
    appliesTo: ['auxiliary', 'flow'],
    template: '{numerator} / {denominator}',
    slots: [
      { key: 'numerator', label: 'Numerator', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
      { key: 'denominator', label: 'Denominator', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
    ],
  },
  {
    id: 'product',
    label: 'Product of two factors',
    description: 'a × b',
    appliesTo: ['auxiliary', 'flow'],
    template: '{a} * {b}',
    slots: [
      { key: 'a', label: 'Factor A', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
      { key: 'b', label: 'Factor B', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
    ],
  },
  {
    id: 'min-clamp',
    label: 'Clamp at zero (MAX)',
    description: 'never drop below zero',
    appliesTo: ['flow', 'auxiliary', 'stock-initial'],
    template: 'MAX(0, {expression})',
    slots: [
      { key: 'expression', label: 'Expression', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
    ],
  },
  {
    id: 'max-capacity',
    label: 'Capacity ceiling (MIN)',
    description: 'never exceed capacity',
    appliesTo: ['flow', 'auxiliary', 'stock-initial'],
    template: 'MIN({expression}, {capacity})',
    slots: [
      { key: 'expression', label: 'Expression', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
      { key: 'capacity', label: 'Capacity', kinds: ['constant', 'auxiliary', 'stock'] },
    ],
  },
  {
    id: 'conditional',
    label: 'Conditional switch',
    description: 'one of two values based on a condition',
    appliesTo: ['auxiliary', 'flow', 'stock-initial'],
    template: 'IF_THEN_ELSE({condition}, {true_expr}, {false_expr})',
    slots: [
      { key: 'condition', label: 'Condition', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
      { key: 'true_expr', label: 'Value if true', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
      { key: 'false_expr', label: 'Value if false', kinds: ['stock', 'flow', 'auxiliary', 'constant'] },
    ],
  },
  {
    id: 'step-input',
    label: 'Step input',
    description: 'sudden permanent change at a time',
    appliesTo: ['flow', 'auxiliary', 'stock-initial'],
    template: 'STEP({height}, {start_time})',
    slots: [
      { key: 'height', label: 'Height', kinds: ['constant', 'auxiliary'] },
      { key: 'start_time', label: 'Start time', kinds: ['constant'] },
    ],
  },
  {
    id: 'pulse-input',
    label: 'Pulse input',
    description: 'brief temporary shock',
    appliesTo: ['flow', 'auxiliary', 'stock-initial'],
    template: 'PULSE({height}, {start_time}, {width})',
    slots: [
      { key: 'height', label: 'Height', kinds: ['constant', 'auxiliary'] },
      { key: 'start_time', label: 'Start time', kinds: ['constant'] },
      { key: 'width', label: 'Width', kinds: ['constant'] },
    ],
  },
];

// Cached per model object: scoring builds the index once per candidate, so
// on a model with several hundred variables selecting a node (which ranks
// patterns for it) took seconds rebuilding the same index. Models are
// replaced, never mutated, on edit.
const variableIndexCache = new WeakMap();

function buildVariableIndex(model) {
  const cached = variableIndexCache.get(model);
  if (cached) return cached;
  const index = new Map();
  const add = (arr, type) => (arr || []).forEach(v => { if (v.name) index.set(v.id, { ...v, type }); });
  add(model.stocks, 'stock');
  add(model.flows, 'flow');
  add(model.auxiliaries, 'auxiliary');
  add(model.constants, 'constant');
  add(model.tableFunctions, 'tableFunction');
  variableIndexCache.set(model, index);
  return index;
}

function getVariableById(model, id) {
  const index = buildVariableIndex(model);
  return index.get(id);
}

function quoteName(name) {
  return BARE_IDENT_RE.test(name) ? name : `"${name}"`;
}

function subscriptRangesOf(model, id) {
  const v = getVariableById(model, id);
  const ids = getSubscripts(v);
  return ids.map(rangeId => (model.subscriptRanges || []).find(r => r.id === rangeId)).filter(Boolean);
}

function hasSubscriptRange(v) {
  return hasSubscripts(v);
}

// Returns the valid reference text for `targetName` when used inside an
// equation owned by `ownerId`. For most cases this is the (possibly quoted)
// bare name. A bare reference to a subscripted target is only valid when the
// owner is subscripted on EXACTLY the same dimensions, in the same declared
// order (the locked "strict, no auto-broadcast" semantics — see
// subscriptUtils.js) — so this indexes whenever the target is subscripted
// and that doesn't hold. One placeholder element per dimension, e.g.
// `[Element1, Element2]` for a 2-dimensional target; the user can pick the
// real element(s) if needed, the placeholders are intentionally obvious.
export function formatReferenceForEquation(model, ownerId, targetName) {
  const owner = getVariableById(model, ownerId);
  const allVariables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const target = allVariables.find(v => v.name === targetName);
  if (!owner || !target) return quoteName(targetName);
  if (hasSubscriptRange(target) && !subscriptsEqualOrdered(getSubscripts(owner), getSubscripts(target))) {
    const ranges = subscriptRangesOf(model, target.id);
    const placeholder = ranges.length > 0
      ? ranges.map((r, i) => r?.elements?.[0] ?? `Element${ranges.length > 1 ? i + 1 : ''}`).join(', ')
      : 'Element';
    return `${quoteName(targetName)}[${placeholder}]`;
  }
  return quoteName(targetName);
}

function candidateMatchesSlot(candidate, slot) {
  return slot.kinds.includes(candidate.type);
}

function scoreCandidateForOwner(model, ownerId, candidate, slot) {
  const owner = getVariableById(model, ownerId);
  if (!owner) return 0;
  let score = 0;

  // Prefer same-kind slots first.
  if (slot.kinds[0] === candidate.type) score += 10;

  // Prefer variables connected on the canvas.
  if (owner.type === 'flow') {
    const flow = owner;
    if (slot.key === 'quantity' && (candidate.id === flow.sourceStockId || candidate.id === flow.destStockId)) score += 30;
    if (slot.key === 'current' && (candidate.id === flow.sourceStockId || candidate.id === flow.destStockId)) score += 30;
    if (slot.key === 'stock' && candidate.id === flow.sourceStockId) score += 25;
  }

  // Avoid referencing the owner itself.
  if (candidate.id === ownerId) score -= 1000;

  // Prefer scalar constants for rate/time parameters (they rarely need to vary).
  if (['rate', 'adjustment_time', 'capacity', 'height', 'start_time', 'width'].includes(slot.key) && candidate.type === 'constant') score += 5;

  // Prefer same subscript range when owner is subscripted.
  if (hasSubscriptRange(owner) && hasSubscriptRange(candidate) && subscriptsEqualOrdered(getSubscripts(owner), getSubscripts(candidate))) score += 10;

  return score;
}

// Try to fill every slot of `pattern` with the best available variable for the
// equation owned by `ownerId` (kind is 'flow', 'auxiliary', or 'stock-initial').
// Returns a map of slotKey → { id, name, type } or null if a slot is unfilled.
export function autoFillSlots(pattern, model, ownerId, kind) {
  const index = buildVariableIndex(model);
  const candidates = Array.from(index.values());
  const assignments = {};
  // Slots are filled independently by score, with no exclusion of a variable
  // already picked for an earlier DISTINCT slot in this same pattern — so a
  // model with too few candidates (e.g. only one stock) could get the SAME
  // variable auto-filled into two different slots. For a pattern like
  // logistic-growth (`rate * stock * (1 - stock/capacity)`), assigning the
  // one stock to both `stock` and `capacity` makes the term
  // `(1 - stock/stock)` always zero — a degenerate equation that parses fine
  // and looks plausible. usedIds tracks candidates already claimed by an
  // earlier slot in this loop so a later slot is left unfilled (prompting
  // the user to pick manually) instead of silently duplicating. This is
  // distinct from a template using the SAME {slotKey} more than once (e.g.
  // logistic-growth's own `{stock}` appearing twice) — that's one slot's
  // single assignment reused at instantiation time, not two slots.
  const usedIds = new Set();
  for (const slot of pattern.slots) {
    const matches = candidates
      .filter(c => candidateMatchesSlot(c, slot))
      .filter(c => !usedIds.has(c.id))
      .map(c => ({ ...c, score: scoreCandidateForOwner(model, ownerId, c, slot) }))
      .filter(c => c.score > -100) // exclude self-reference
      .sort((a, b) => b.score - a.score);
    const chosen = matches[0] || null;
    assignments[slot.key] = chosen;
    if (chosen) usedIds.add(chosen.id);
  }
  return assignments;
}

// Replace {slotKey} placeholders in the template with the assigned variable
// names, formatted correctly for the equation owner. Missing assignments leave
// the placeholder in place.
export function instantiatePattern(pattern, assignments, model, ownerId) {
  return pattern.template.replace(/\{(\w+)\}/g, (match, key) => {
    const assigned = assignments[key];
    if (!assigned) return match;
    return formatReferenceForEquation(model, ownerId, assigned.name);
  });
}

// Returns a list of patterns applicable to the variable, each with a ranked
// auto-fill map. `kind` is 'flow', 'auxiliary', or 'stock-initial'.
export function suggestPatternsForVariable(model, variableId, kind) {
  const owner = getVariableById(model, variableId);
  if (!owner) return [];

  const applicable = EQUATION_PATTERNS.filter(p => p.appliesTo.includes(kind));

  return applicable.map(pattern => {
    const assignments = autoFillSlots(pattern, model, variableId, kind);
    const score = computePatternScore(pattern, assignments, owner);
    return { pattern, assignments, score };
  }).sort((a, b) => b.score - a.score);
}

function computePatternScore(pattern, assignments, owner) {
  let score = 0;

  // Patterns that can auto-fill all slots rank higher.
  const filled = pattern.slots.filter(s => assignments[s.key]).length;
  const total = pattern.slots.length;
  score += (filled / total) * 50;

  // Boost patterns whose slot names align with the variable's role.
  if (owner.type === 'flow') {
    if (pattern.id === 'net-flow') score += 10;
    if (owner.sourceStockId && pattern.id === 'proportional-growth') score += 5;
    if (owner.destStockId && pattern.id === 'gap-closure') score += 5;
  }

  // Prefer simpler patterns first as a tie-breaker.
  score -= total * 2;

  return score;
}

// Return all variables that can fill a given slot, sorted by relevance.
export function candidatesForSlot(model, ownerId, slot) {
  const index = buildVariableIndex(model);
  return Array.from(index.values())
    .filter(c => candidateMatchesSlot(c, slot))
    .map(c => ({ ...c, score: scoreCandidateForOwner(model, ownerId, c, slot) }))
    .filter(c => c.score > -100)
    .sort((a, b) => b.score - a.score);
}
