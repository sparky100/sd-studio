// getVariableTypes(model) → Map<string, 'stock'|'flow'|'auxiliary'|'constant'|'table'|'time'>
// Maps every object name in the model to its object type, independent of
// equation context — used by EquationEditor's syntax highlighter to color a
// referenced name the same way its node is colored on the canvas (stock
// blue, flow teal, auxiliary orange, etc.), so an equation shows what kind
// of object each name is, not just that it's a valid one. A later name wins
// on collision (there shouldn't be duplicate names across categories, but
// stocks are listed first so they'd lose to a same-named flow/aux rather
// than silently winning by insertion order).
import { initialEvaluableAuxNames } from '../../engine/initialEvaluation.js';

export function getVariableTypes(model) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [] } = model;
  const types = new Map();
  const addAll = (arr, type) => { for (const item of arr) { if (item.name) types.set(item.name, type); } };
  addAll(stocks, 'stock');
  addAll(flows, 'flow');
  addAll(auxiliaries, 'auxiliary');
  addAll(constants, 'constant');
  addAll(tableFunctions, 'table');
  types.set('TIME', 'time');
  if (model.experimentDefaults?.startDate) types.set('DATE', 'time');
  return types;
}

// getVariableNames(model, context, excludeId?) → Set<string>
// Returns the valid variable names for a given equation context.

// initialEvaluableAuxNames parses every auxiliary and its dependency chain —
// too much to redo on each keystroke in the equation editor. Cached per model
// object: a model is replaced, never mutated, on edit, so identity is a
// sound key and a rename misses the cache exactly once.
const INITIAL_AUX_CACHE = new WeakMap();
function initialEvaluableAuxNamesCached(model) {
  let cached = INITIAL_AUX_CACHE.get(model);
  if (!cached) {
    cached = initialEvaluableAuxNames(model);
    INITIAL_AUX_CACHE.set(model, cached);
  }
  return cached;
}

export function getVariableNames(model, context, excludeId = null) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [] } = model;

  const names = new Set();
  // DATE mirrors TIME everywhere below, but only when a Start Date is
  // configured — validateModel (E12) blocks any equation referencing DATE
  // without one, so keeping it out of autocomplete until then avoids
  // suggesting a name that would fail validation.
  const dateAvailable = !!model.experimentDefaults?.startDate;

  const addNames = (arr, excludeId) => {
    for (const item of arr) {
      if (item.id !== excludeId && item.name) names.add(item.name);
    }
  };

  switch (context) {
    case 'stock-initial':
      // Constants, and — since the "named initial steps" work — an auxiliary
      // that is initial-evaluable (built only from constants, TIME/DATE and
      // LOOKUP). The validator and integrator already allow these
      // (initialEvaluation.js is their single source of truth); the editor
      // must agree, or it flags a valid initial like `uncapped_unit_rate`
      // with a false "isn't a variable in this model". Still no stocks,
      // flows, or bare TIME/DATE.
      addNames(constants, null);
      for (const name of initialEvaluableAuxNamesCached(model)) names.add(name);
      break;

    case 'flow':
      addNames(stocks, null);
      addNames(flows, excludeId); // flows may reference other flows (exclude self)
      addNames(auxiliaries, null);
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
      break;

    case 'auxiliary':
      addNames(stocks, null);
      addNames(flows, null); // a calculation may read a flow's rate (engine evaluates them together)
      addNames(auxiliaries, excludeId); // exclude self
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
      break;

    case 'table-input':
      addNames(stocks, null);
      addNames(auxiliaries, null);
      addNames(constants, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
      break;

    default:
      addNames(stocks, null);
      addNames(flows, null);
      addNames(auxiliaries, null);
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
  }

  return names;
}
