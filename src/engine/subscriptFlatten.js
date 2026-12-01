// Element-level view of a subscripted model, for loop dominance (ADR-041).
// Pure — no React/DOM.
//
// Loops That Matter works on scalar variables. A subscripted variable is, to
// the integrator, one scalar per (composite) element evaluated from the same
// equation, so the analysis runs on exactly that: every element becomes its
// own scalar variable, and every reference is resolved the way the
// integrator resolves it at that element —
//
//   - a bare reference to a variable on the same dimensions, in the same
//     order, is that variable's value at the same element;
//   - Var[A, B] is that one element;
//   - SUM/MEAN/VMAX/VMIN(Var) reads every element: SUM becomes the sum of
//     the element variables, MEAN that sum over the count, VMAX/VMIN a chain
//     of two-argument MAX/MIN. Element-level attribution of an aggregate is
//     then ordinary attribution: moving only Var[East] moves the SUM by
//     exactly East's change, and only the element that is the maximum moves
//     a VMAX;
//   - an except-clause (exceptEquations) is that element's own equation.
//
// Element variables keep the override key form as their id ("<id>::<el>",
// applyOverrides.js) and read as "Name[el]" (or "Name[a, b]") — the way an
// equation would index them. A finished run's per-element series ({ el: v }
// per step) are split the same way, so the scalar analysis reads them
// unchanged. Scalar variables keep their own id and name.

import { parseEquation, AGGREGATION_FNS, BARE_IDENT_RE, getComputeDependencies } from './equations.js';
import { getSubscripts, hasSubscripts, elementsOfSubscripts, subscriptsEqualOrdered, elementVariableName } from './subscriptUtils.js';
import { designCycleKey, dedupeInOrder } from './loopKeys.js';

export { elementVariableName };

export const ELEMENT_ID_SEP = '::';

export function isSubscriptedModel(model) {
  return [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])].some(hasSubscripts);
}

// The Design loop an element loop is an instance of, from its element node
// ids: every variable once, as a designCycleKey. Used as the grouping key of
// the element-model loop search, so the loop cap counts mechanisms rather
// than the segment copies of them (and the same key the canvas folds by).
export function elementCycleKey(nodeIds, origin) {
  const base = nodeIds.map(id => origin.get(id)?.baseId ?? id);
  return designCycleKey(dedupeInOrder(base));
}

function formatNumber(value) {
  const s = String(value);
  if (!/e/i.test(s)) return s;
  return value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
}

const quoted = name => (BARE_IDENT_RE.test(name) ? name : `"${name}"`);

// Equation text from an AST (fully parenthesised, so precedence is never
// in question). Every name the element model uses is a plain name.
function serialize(node) {
  switch (node.type) {
    case 'Num': return formatNumber(node.value);
    case 'Var': return quoted(node.name);
    case 'Unary': return `-(${serialize(node.operand)})`;
    case 'Not': return `NOT (${serialize(node.operand)})`;
    case 'BinOp': return `(${serialize(node.left)} ${node.op} ${serialize(node.right)})`;
    case 'Call': return `${node.name}(${node.args.map(serialize).join(', ')})`;
    default: throw new Error(`Cannot write AST node type '${node.type}'.`);
  }
}

class FlattenError extends Error {}

// Builds the element model. Returns { model, origin } where origin maps an
// element variable's id to { baseId, element } (element null for a scalar
// variable), or { unsupported: reason } when some part of the model can't be
// expressed per element (a reason, not a guess):
//   'unreadable' an equation that doesn't parse
//   'table'      a table function whose input is subscripted
export function flattenSubscriptedModel(model) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [], causalLinks = [], subscriptRanges = [] } = model;
  const rangeById = Object.fromEntries(subscriptRanges.map(r => [r.id, r]));
  const all = [...stocks, ...flows, ...auxiliaries, ...constants];
  const byName = new Map(all.map(v => [v.name, v]));
  const subsOf = new Map(all.map(v => [v.id, getSubscripts(v)]));
  const elementsOf = v => elementsOfSubscripts(subsOf.get(v.id), rangeById);
  const origin = new Map();

  for (const tf of tableFunctions) {
    const input = all.find(v => v.id === tf.inputVariableId);
    if (input && hasSubscripts(input)) return { unsupported: 'table' };
  }

  const allNames = new Set(all.map(v => v.name));
  for (const tf of tableFunctions) allNames.add(tf.name);
  allNames.add('TIME');
  allNames.add('DATE');

  // Each table function → one curve per element when it declares
  // dimensions; the base xyData is the default for an element with no
  // exception. A scalar table function stays as it is.
  const flatTables = tableFunctions.flatMap(tf => {
    const subs = Array.isArray(tf.subscripts) ? tf.subscripts : [];
    if (subs.length === 0) return [tf];
    const elements = elementsOfSubscripts(subs, rangeById);
    return [tf, ...elements.map(element => {
      const copy = {
        ...tf,
        id: `${tf.id}${ELEMENT_ID_SEP}${element}`,
        name: elementVariableName(tf.name, element),
        xyData: tf.exceptTables?.[element] ?? tf.xyData,
      };
      delete copy.subscripts;
      delete copy.exceptTables;
      return copy;
    })];
  });

  // One element's copy of an equation AST, owner subscripted on `ownerSubs`.
  function rewrite(node, ownerSubs, element) {
    if (!node || typeof node !== 'object') return node;
    if (node.type === 'Call' && node.name === 'LOOKUP') {
      const first = node.args?.[0];
      if (first?.type === 'Var') {
        const tf = tableFunctions.find(t => t.name === first.name);
        if (tf?.subscripts?.length && element && subscriptsEqualOrdered(tf.subscripts, ownerSubs)) {
          return {
            ...node,
            args: [{ ...first, name: elementVariableName(tf.name, element) }, rewrite(node.args[1], ownerSubs, element)],
          };
        }
      }
    }
    if (node.type === 'Var') {
      const target = byName.get(node.name);
      if (!target || !hasSubscripts(target)) return node;
      // Only a same-dimensions bare reference resolves (the validator
      // rejects any other); the element must exist on the target.
      if (ownerSubs.length && subscriptsEqualOrdered(subsOf.get(target.id), ownerSubs)) {
        return { type: 'Var', name: elementVariableName(target.name, element) };
      }
      throw new FlattenError('unreadable');
    }
    if (node.type === 'IndexedVar') {
      const target = byName.get(node.name);
      if (!target || !hasSubscripts(target)) throw new FlattenError('unreadable');
      return { type: 'Var', name: elementVariableName(target.name, node.indices.join('|')) };
    }
    if (node.type === 'Call' && AGGREGATION_FNS.has(node.name)) {
      const arg = node.args[0];
      const partial = arg?.type === 'IndexedVar' && arg.marked?.some(Boolean);
      const target = (arg?.type === 'Var' || partial) ? byName.get(arg.name) : null;
      if (!target || !hasSubscripts(target)) throw new FlattenError('unreadable');
      let selected;
      if (partial) {
        const targetSubs = subsOf.get(target.id);
        const markedIds = arg.indices.map(token => (
          rangeById[token] ? token : Object.keys(rangeById).find(id => rangeById[id]?.name === token)
        ));
        if (markedIds.some(id => !id) || arg.indices.some((_, i) => !arg.marked[i])) throw new FlattenError('unreadable');
        const unknown = markedIds.find(id => !targetSubs.includes(id));
        if (unknown) throw new FlattenError('unreadable');
        const live = targetSubs.filter(id => !markedIds.includes(id));
        if (!subscriptsEqualOrdered(live, ownerSubs)) throw new FlattenError('unreadable');
        const ownerParts = element ? String(element).split('|') : [];
        selected = elementsOf(target).filter(el => {
          const parts = el.split('|');
          let liveIndex = 0;
          for (let pos = 0; pos < targetSubs.length; pos++) {
            if (markedIds.includes(targetSubs[pos])) continue;
            if (parts[pos] !== ownerParts[liveIndex]) return false;
            liveIndex++;
          }
          return true;
        });
      } else {
        selected = elementsOf(target);
      }
      const items = selected.map(el => ({ type: 'Var', name: elementVariableName(target.name, el) }));
      if (items.length === 0) return { type: 'Num', value: 0 };
      const chain = op => items.reduce((acc, it) => (acc ? op(acc, it) : it), null);
      switch (node.name) {
        case 'SUM': return chain((a, b) => ({ type: 'BinOp', op: '+', left: a, right: b }));
        case 'MEAN': return { type: 'BinOp', op: '/', left: chain((a, b) => ({ type: 'BinOp', op: '+', left: a, right: b })), right: { type: 'Num', value: items.length } };
        case 'VMAX': return chain((a, b) => ({ type: 'Call', name: 'MAX', args: [a, b] }));
        case 'VMIN': return chain((a, b) => ({ type: 'Call', name: 'MIN', args: [a, b] }));
      }
    }
    const out = { ...node };
    if (node.left) out.left = rewrite(node.left, ownerSubs, element);
    if (node.right) out.right = rewrite(node.right, ownerSubs, element);
    if (node.operand) out.operand = rewrite(node.operand, ownerSubs, element);
    if (node.args) out.args = node.args.map(a => rewrite(a, ownerSubs, element));
    return out;
  }

  // Equation text for one element (or the scalar variable), rewritten.
  const textCache = new Map();
  function equationFor(text, ownerSubs, element) {
    if (text == null || !String(text).trim()) return text;
    let parsed = textCache.get(text);
    if (!parsed) { parsed = parseEquation(text, allNames); textCache.set(text, parsed); }
    if (!parsed.ok) throw new FlattenError('unreadable');
    return serialize(rewrite(parsed.ast, ownerSubs, element));
  }

  // Each variable → its element variables (a scalar → itself, unchanged
  // apart from its equation).
  function expand(v, eqField) {
    const subs = subsOf.get(v.id);
    if (!subs.length) {
      origin.set(v.id, { baseId: v.id, element: null });
      return [eqField && v[eqField] != null ? { ...v, [eqField]: equationFor(v[eqField], [], null) } : { ...v }];
    }
    return elementsOf(v).map(el => {
      const id = `${v.id}${ELEMENT_ID_SEP}${el}`;
      origin.set(id, { baseId: v.id, element: el });
      const copy = { ...v, id, name: elementVariableName(v.name, el) };
      delete copy.subscript; delete copy.subscripts; delete copy.exceptEquations;
      if (eqField) copy[eqField] = equationFor(v.exceptEquations?.[el] ?? v[eqField], subs, el);
      return copy;
    });
  }

  let flat;
  try {
    const flatStocks = stocks.flatMap(s => expand(s, 'initialEquation'));
    const flatConstants = constants.flatMap(c => {
      const subs = subsOf.get(c.id);
      if (!subs.length) { origin.set(c.id, { baseId: c.id, element: null }); return [{ ...c }]; }
      return expand(c, null).map(copy => ({ ...copy, value: Number(c.value?.[origin.get(copy.id).element] ?? 0) }));
    });
    const flatAux = auxiliaries.flatMap(a => expand(a, 'equation'));
    const stockIdFor = (stockId, flowEl) => {
      if (!stockId) return stockId;
      const s = stocks.find(x => x.id === stockId);
      if (!s) return stockId;
      const sSubs = subsOf.get(s.id);
      // The integrator only moves material between like shapes: a scalar
      // flow into a scalar stock, an element into the same element.
      if (flowEl == null) return sSubs.length ? null : stockId;
      if (!sSubs.length) return null;
      return elementsOf(s).includes(flowEl) ? `${stockId}${ELEMENT_ID_SEP}${flowEl}` : null;
    };
    const flatFlows = flows.flatMap(f => expand(f, 'equation').map(copy => {
      const el = origin.get(copy.id).element;
      return { ...copy, sourceStockId: stockIdFor(f.sourceStockId, el), destStockId: stockIdFor(f.destStockId, el) };
    }));
    flat = { stocks: flatStocks, flows: flatFlows, auxiliaries: flatAux, constants: flatConstants, tableFunctions: flatTables };
  } catch (e) {
    if (e instanceof FlattenError) return { unsupported: e.message };
    throw e;
  }

  // Drawn links between scalars stay as drawn. A drawn link touching a
  // subscripted variable becomes one link per element-level read it backs
  // (same polarity), so Design's polarity still decides the loop's type.
  const elementsByBase = new Map();
  for (const [id, o] of origin) {
    if (!elementsByBase.has(o.baseId)) elementsByBase.set(o.baseId, []);
    elementsByBase.get(o.baseId).push(id);
  }
  const flatByName = new Map([...flat.stocks, ...flat.flows, ...flat.auxiliaries, ...flat.constants].map(v => [v.name, v]));
  const flatNames = new Set([...flatByName.keys(), ...flatTables.map(t => t.name), 'TIME', 'DATE']);
  const readsOf = new Map(); // element variable id → Set of element ids it reads
  for (const z of [...flat.flows, ...flat.auxiliaries]) {
    if (!z.equation || !String(z.equation).trim()) continue;
    const p = parseEquation(z.equation, flatNames);
    if (!p.ok) continue;
    readsOf.set(z.id, new Set([...getComputeDependencies(p.ast)].map(n => flatByName.get(n)?.id).filter(Boolean)));
  }
  const flatLinks = [];
  for (const link of causalLinks) {
    const fromSubs = subsOf.get(link.fromId), toSubs = subsOf.get(link.toId);
    if (!fromSubs?.length && !toSubs?.length) { flatLinks.push(link); continue; }
    for (const toId of elementsByBase.get(link.toId) || []) {
      const reads = readsOf.get(toId);
      if (!reads) continue;
      for (const fromId of elementsByBase.get(link.fromId) || []) {
        if (reads.has(fromId)) flatLinks.push({ ...link, id: `${link.id}@${fromId}>${toId}`, fromId, toId });
      }
    }
  }

  const { subscriptRanges: _ranges, ...rest } = model;
  return { model: { ...rest, ...flat, causalLinks: flatLinks }, origin };
}

// A finished run's series, split per element to match the element model.
export function flattenSubscriptedResult(result, flat) {
  if (!result) return result;
  const timeSeries = {};
  for (const [id, series] of Object.entries(result.timeSeries || {})) {
    if (!Array.isArray(series) || !series.some(v => v !== null && typeof v === 'object')) { timeSeries[id] = series; continue; }
    for (const [flatId, o] of flat.origin) {
      if (o.baseId !== id || o.element == null) continue;
      timeSeries[flatId] = series.map(v => (v && typeof v === 'object' ? v[o.element] : undefined));
    }
  }
  return { ...result, timeSeries };
}

// A finished element-model run, reassembled into the original model's shape.
// Used only when a model's whole-variable dependency graph is cyclic but its
// element graph is not: the run then happens per element, and the caller
// still sees `{ East: …, West: … }` series and per-element final states.
export function unflattenSubscriptedResult(flatResult, flat) {
  if (!flatResult) return flatResult;
  const timeSeries = {};
  const finalState = {};
  const flatIds = new Set();
  for (const [flatId, o] of flat.origin) {
    flatIds.add(flatId);
    const series = flatResult.timeSeries?.[flatId];
    if (o.element == null) {
      if (series) timeSeries[o.baseId] = series;
      if (flatResult.finalState && Object.prototype.hasOwnProperty.call(flatResult.finalState, flatId)) {
        finalState[o.baseId] = flatResult.finalState[flatId];
      }
      continue;
    }
    if (series) {
      if (!timeSeries[o.baseId]) timeSeries[o.baseId] = (flatResult.timeAxis || []).map(() => ({}));
      for (let i = 0; i < series.length; i++) timeSeries[o.baseId][i][o.element] = series[i];
    }
    if (flatResult.finalState && Object.prototype.hasOwnProperty.call(flatResult.finalState, flatId)) {
      if (!finalState[o.baseId] || typeof finalState[o.baseId] !== 'object') finalState[o.baseId] = {};
      finalState[o.baseId][o.element] = flatResult.finalState[flatId];
    }
  }
  // A flat series whose variable is not in origin (should not happen) is
  // copied through rather than dropped.
  for (const [id, series] of Object.entries(flatResult.timeSeries || {})) {
    if (!flatIds.has(id)) timeSeries[id] = series;
  }
  return { ...flatResult, timeSeries, finalState };
}

// Small cache: the canvas asks about the same model again on every render.
const recent = [];
const FIELDS = ['stocks', 'flows', 'auxiliaries', 'constants', 'causalLinks', 'tableFunctions', 'subscriptRanges'];
export function cachedFlatten(model) {
  const refs = FIELDS.map(f => model[f]);
  const hit = recent.find(e => e.refs.every((r, i) => r === refs[i]));
  if (hit) return hit.flat;
  const flat = flattenSubscriptedModel(model);
  recent.unshift({ refs, flat });
  if (recent.length > 4) recent.pop();
  return flat;
}

// What an element-level loop is in the model as drawn: its variables
// (each once, in order — what Design highlights), the elements it runs
// through, and the stableId of the Design loop it is one instance of (null
// when, read per variable, it isn't a simple loop — e.g. it passes the same
// variable at two elements). Link ids follow loops.js.
export function describeElementLoop(nodeIds, flat, baseModel) {
  const base = nodeIds.map(id => flat.origin.get(id)?.baseId ?? id);
  const elements = [...new Set(nodeIds.map(id => flat.origin.get(id)?.element).filter(e => e != null))];
  const baseNodeIds = [...new Set(base)];
  let baseStableId = null;
  if (baseNodeIds.length === base.length) {
    const drawn = new Map((baseModel.causalLinks || []).map(l => [`${l.fromId}>${l.toId}`, l.id]));
    const flowById = new Map((baseModel.flows || []).map(f => [f.id, f]));
    const stockIds = new Set((baseModel.stocks || []).map(s => s.id));
    const linkIds = base.map((from, i) => {
      const to = base[(i + 1) % base.length];
      const d = drawn.get(`${from}>${to}`);
      if (d) return d;
      if (stockIds.has(to) && flowById.has(from)) return flowById.get(from).destStockId === to ? `__pipe__${from}__out` : `__pipe__${from}__feedback`;
      if (flowById.get(to)?.sourceStockId === from) return `__pipe__${to}__in`;
      return `__eq__${from}__${to}`;
    });
    baseStableId = linkIds.slice().sort().join('|');
  }
  return { baseNodeIds, elements, baseStableId };
}
