// Read-only graph of ONE feedback loop for the dependency view's loop mode:
// the loop's variables in order and the links between them, each with its
// sign. Nothing else in the model is drawn, so a loop in a large model reads
// as clearly as one in a small model. The canvas highlighting is separate and
// unchanged; this only feeds FocusedDependencyView.
import { findVariable } from '../../engine/modelExplanation.js';
import { tableMonotonicity } from '../../engine/polarityInference.js';
import { equationPolarity } from './focusedDependencyGraph.js';
import { exploreLoopsThrough } from '../../engine/loopPaths.js';
import { loopNameWithCode } from '../shared/loopCodes.js';

// The dependency view's history and refocus work on ids; a loop gets one that
// can't clash with a variable id.
export const LOOP_TARGET_PREFIX = 'loop:';
export const loopTargetId = loop => `${LOOP_TARGET_PREFIX}${loop.stableId}`;
export const isLoopTargetId = id => typeof id === 'string' && id.startsWith(LOOP_TARGET_PREFIX);
export const stableIdOfTarget = id => id.slice(LOOP_TARGET_PREFIX.length);

const pathStart = (nodeIds, nameOf) => nodeIds.slice(0, 3).map(nameOf).join(' → ') + (nodeIds.length > 3 ? ' → …' : '');

// What the loop is called in the view: its mechanism name with its code
// beside it ("Sleepy elves · R3"), else its code alone, else, for a loop
// with no numbered label, the start of its path.
export function loopDisplayName(model, loop, nameOf) {
  const named = model.loopNames?.[loop.stableId]?.trim() || loop.mechanismName?.trim();
  const code = /\d/.test(loop.label || '') ? loop.label : null;
  if (named || code) return loopNameWithCode(named, code);
  return pathStart(rotateToStock(model, loop.nodeIds || []), nameOf);
}

// The sign of one step a → b of the loop and where it comes from. Matches
// how engine/loops.js classifies the loop: a drawn link is the edge when
// there is one, a flow into a stock is +, a flow out of one −, otherwise the
// reading equation's sign.
function stepRelationship(model, loop, from, to) {
  const linkIds = new Set(loop.linkIds || []);
  const flow = (model.flows || []).find(item => item.id === from);
  const drawn = (model.causalLinks || []).filter(link => link.fromId === from && link.toId === to);
  const link = drawn.find(item => linkIds.has(item.id)) || (!linkIds.size ? drawn[0] : null);
  if (linkIds.has(`__pipe__${from}__out`) || (!link && flow?.destStockId === to && !linkIds.has(`__pipe__${from}__feedback`))) {
    return { type: 'inflow', polarity: '+' };
  }
  if (linkIds.has(`__pipe__${from}__feedback`) || (!link && flow?.sourceStockId === to)) {
    return { type: 'outflow', polarity: '-' };
  }
  if (link) {
    return { type: 'equation', causalLinkId: link.id, polarity: link.polarity === '+' || link.polarity === '-' ? link.polarity : null };
  }
  const table = (model.tableFunctions || []).find(item => item.id === to && item.inputVariableId === from);
  if (table) {
    const sign = tableMonotonicity(table);
    return { type: 'equation', polarity: sign === '+' || sign === '-' ? sign : null };
  }
  const source = findVariable(model, from)?.variable;
  return { type: 'equation', polarity: source ? equationPolarity(model, to, source.name) : null };
}

// Start at the loop's first stock, so the ring reads from the thing that
// accumulates; a loop with no stock keeps its own order.
function rotateToStock(model, nodeIds) {
  const stockIds = new Set((model.stocks || []).map(stock => stock.id));
  const start = nodeIds.findIndex(id => stockIds.has(id));
  return start > 0 ? [...nodeIds.slice(start), ...nodeIds.slice(0, start)] : nodeIds;
}

export function buildFocusedLoopGraph(model, loop) {
  if (!loop?.nodeIds?.length) return null;
  const nameOf = id => findVariable(model, id)?.variable?.name ?? id;
  const ordered = rotateToStock(model, loop.nodeIds);
  // A loop whose variables have since been deleted can't be drawn.
  if (ordered.some(id => !findVariable(model, id))) return null;
  const unsigned = new Set((loop.unsignedLinks || []).map(link => `${link.fromId}>${link.toId}`));
  const nodes = ordered.map((id, order) => {
    const found = findVariable(model, id);
    return { id, kind: found.kind, name: found.variable.name, order, expandable: false };
  });
  const edges = ordered.map((from, i) => {
    const to = ordered[(i + 1) % ordered.length];
    const step = stepRelationship(model, loop, from, to);
    const sign = step.type === 'inflow' ? 1 : step.type === 'outflow' ? -1 : step.polarity === '+' ? 1 : step.polarity === '-' ? -1 : null;
    // Unchecked: the loop search couldn't confirm this sign, or there is none.
    const unchecked = unsigned.has(`${from}>${to}`) || sign === null;
    return {
      id: JSON.stringify([from, to, step.type]), source: from, target: to, type: step.type,
      ...(step.polarity ? { polarity: step.polarity } : {}),
      ...(sign !== null ? { contributionSign: sign } : {}),
      ...(step.causalLinkId ? { causalLinkId: step.causalLinkId } : {}),
      ...(unchecked ? { unchecked: true } : {}),
      // Every step is feedback here; the dashed "feedback" styling would say nothing.
      cycle: false,
    };
  });
  const name = loopDisplayName(model, loop, nameOf);
  return {
    targetId: loopTargetId(loop),
    direction: 'loop',
    loop,
    name,
    label: `Loop · ${name}`,
    nodes,
    edges,
    uncheckedLinks: edges.filter(edge => edge.unchecked)
      .map(edge => ({ ...edge, fromName: nameOf(edge.source), toName: nameOf(edge.target) })),
    warnings: [],
  };
}

// How many loops a picker lists before pointing at Model → Loops, matching
// the dependency view's other caps.
export const LOOP_CHOICES = 8;
// How many paths the search through one variable looks at. The ranked loops
// come first; these fill in, shortest first.
const SEARCH_LIMIT = 50;

const takesStep = (loop, { source, target }) => (loop.nodeIds || []).some((id, i, ids) => id === source && ids[(i + 1) % ids.length] === target);

// `known`: loops already listed elsewhere (the canvas's), so a path found
// here keeps the number it has there (R3) rather than just its type.
function candidateLoops(model, variableId, rankedLoops, known = []) {
  const byStableId = new Map(known.map(loop => [loop.stableId, loop]));
  const ranked = (rankedLoops || []).filter(loop => loop.nodeIds?.includes(variableId));
  const found = exploreLoopsThrough(model, variableId, SEARCH_LIMIT);
  const shortest = [...found.loops].sort((a, b) => a.nodeIds.length - b.nodeIds.length);
  const named = new Map(Object.entries(model.loopNames || {}));
  const merged = new Map();
  for (const found of [...ranked, ...shortest]) {
    const loop = byStableId.get(found.stableId) || found;
    if (!merged.has(loop.stableId)) merged.set(loop.stableId, named.has(loop.stableId) ? { ...loop, mechanismName: named.get(loop.stableId) } : loop);
  }
  return { loops: [...merged.values()], truncated: found.truncated };
}

// The loops through a variable, for the dependency view's picker.
export function loopsThroughVariable(model, variableId, rankedLoops = [], cap = LOOP_CHOICES, known = []) {
  const { loops, truncated } = candidateLoops(model, variableId, rankedLoops, known);
  return { loops: loops.slice(0, cap), more: loops.length > cap || truncated };
}

// Other loops that take the same step (one link) as the loop on screen.
export function loopsSharingStep(model, step, currentLoop, rankedLoops = [], known = []) {
  const { loops, truncated } = candidateLoops(model, step.source, rankedLoops, known);
  const nameOf = id => findVariable(model, id)?.variable?.name ?? id;
  return {
    loops: loops.filter(loop => loop.stableId !== currentLoop?.stableId && takesStep(loop, step)),
    more: truncated,
    nameOf: loop => loopDisplayName(model, loop, nameOf),
  };
}

// One line per loop in a picker, name first as everywhere else:
// "Price and demand · R3", or for a loop with no number
// "Reinforcing · Customers → churn → …".
export function loopChoiceLabel(model, loop) {
  const nameOf = id => findVariable(model, id)?.variable?.name ?? id;
  const named = model.loopNames?.[loop.stableId]?.trim() || loop.mechanismName?.trim();
  const path = pathStart(rotateToStock(model, loop.nodeIds || []), nameOf);
  if (/\d/.test(loop.label || '')) return loopNameWithCode(named || path, loop.label);
  return `${loop.type === 'R' ? 'Reinforcing' : 'Balancing'} · ${named || path}`;
}
