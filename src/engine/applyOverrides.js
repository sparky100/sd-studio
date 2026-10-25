// Pure function — produces a modified model_json with parameter overrides applied.
// Used by sensitivity analysis (item 1) and scenario comparison (item 2) to build
// the N model variants passed into batchRun(). No React, no DOM, no Supabase.

import { hasSubscripts, getSubscripts, elementsOfSubscripts } from './subscriptUtils.js';

// overrides: { [overrideKey]: number } — only constants (value) and stock
// initial conditions (initialEquation, as a numeric literal) may be
// overridden. 3I (FN-08/ADR-033) override-key forms:
//   'id'            — a scalar variable, or a subscripted one applied
//                     UNIFORMLY to every element
//   'id::element'   — one composite element of a subscripted variable
//                     (composeElementKey format, e.g. 'c1::North' or
//                     'c1::North|Widget')
// Unknown ids/elements (e.g. a variable or element deleted since a scenario
// was saved) are ignored, and their keys are returned in `skipped` so
// callers can warn the user.

export const OVERRIDE_ELEMENT_SEP = '::';

export function parseOverrideKey(key) {
  const i = key.indexOf(OVERRIDE_ELEMENT_SEP);
  return i === -1
    ? { id: key, element: null }
    : { id: key.slice(0, i), element: key.slice(i + OVERRIDE_ELEMENT_SEP.length) };
}

export function applyOverrides(modelJson, overrides = {}) {
  const entries = Object.entries(overrides || {});
  if (entries.length === 0) {
    return { model: modelJson, skipped: [] };
  }

  const rangeById = Object.fromEntries((modelJson.subscriptRanges || []).map(r => [r.id, r]));
  const constants = [...(modelJson.constants || [])];
  const stocks = [...(modelJson.stocks || [])];
  const skipped = [];

  for (const [key, value] of entries) {
    const { id, element } = parseOverrideKey(key);

    const cIdx = constants.findIndex(c => c.id === id);
    if (cIdx !== -1) {
      const c = constants[cIdx];
      if (!hasSubscripts(c)) {
        if (element) { skipped.push(key); continue; } // scalar constant has no elements
        constants[cIdx] = { ...c, value };
        continue;
      }
      const elements = elementsOfSubscripts(getSubscripts(c), rangeById);
      if (elements.length === 0) { skipped.push(key); continue; } // ranges missing/deleted — nothing addressable, never clobber the map
      if (element) {
        if (!elements.includes(element)) { skipped.push(key); continue; }
        constants[cIdx] = { ...c, value: { ...(c.value || {}), [element]: value } };
      } else {
        // Uniform: one value for every element.
        constants[cIdx] = { ...c, value: Object.fromEntries(elements.map(e => [e, value])) };
      }
      continue;
    }

    const sIdx = stocks.findIndex(s => s.id === id);
    if (sIdx !== -1) {
      const s = stocks[sIdx];
      if (!hasSubscripts(s)) {
        if (element) { skipped.push(key); continue; }
        stocks[sIdx] = { ...s, initialEquation: String(value) };
        continue;
      }
      const elements = elementsOfSubscripts(getSubscripts(s), rangeById);
      if (elements.length === 0) { skipped.push(key); continue; } // ranges missing/deleted — see the constants branch
      if (element) {
        if (!elements.includes(element)) { skipped.push(key); continue; }
        // A subscripted stock's per-element initial lives in its
        // except-equations (the same per-element override mechanism the
        // editor uses) — the default initialEquation still covers every
        // other element.
        stocks[sIdx] = { ...s, exceptEquations: { ...(s.exceptEquations || {}), [element]: String(value) } };
      } else {
        // Uniform: one initial for every element — the default equation
        // covers all, so per-element exceptions are cleared (this operates
        // on the run's snapshot copy, never the saved model).
        stocks[sIdx] = { ...s, initialEquation: String(value), exceptEquations: {} };
      }
      continue;
    }

    skipped.push(key);
  }

  return { model: { ...modelJson, constants, stocks }, skipped };
}

// Variables a sensitivity sweep or scenario override may target — constants and
// stock initial conditions only (flows/auxiliaries are derived, not parameters).
// 3I (FN-08): subscripted variables are included now — expanded to one row
// per composite element ('id::element' keys) when the element count is
// small enough for a usable slider/scenario list, else offered as a single
// uniform row ('id' key, applied to every element). `baseId` always names
// the underlying model variable, for callers that join back to
// model.constants/stocks (e.g. LiveParameterSliders' isBoolean lookup).
const EXPAND_ELEMENT_LIMIT = 12;

// Attaches `description` only when the underlying variable actually has one
// — never an empty-string default. Callers (LiveParameterSliders,
// ScenarioPanel) can then just check `p.description` truthiness, and
// existing exact-shape tests (`toEqual` against object literals with no
// `description` key) stay unaffected: an always-present `description: ''`
// would break those, a genuinely absent key doesn't.
function withDescription(row, description) {
  if (description) row.description = description;
  return row;
}

// Attaches `min`/`max`/`displayAsPercent` only when the constant actually
// defines them — mirrors withDescription's "never an always-present key"
// contract so existing exact-shape tests (`toEqual` against object
// literals) are unaffected. A subscripted constant may give one element its
// own bounds (`elementBounds: { East: { min, max } }`); every other element
// uses the parent's, and an element with no bounds keeps the parent's.
// Needed so computeSliderRange (sliderUtils.js) can use the authored range
// instead of silently falling back to a synthetic ±50%-of-value range.
function withBounds(row, c, element = null) {
  const per = element != null ? c.elementBounds?.[element] : null;
  const min = per?.min ?? c.min;
  const max = per?.max ?? c.max;
  const percent = per?.displayAsPercent ?? c.displayAsPercent;
  if (min != null) row.min = min;
  if (max != null) row.max = max;
  if (percent) row.displayAsPercent = percent;
  return row;
}

export function listOverridableVariables(modelJson) {
  const rangeById = Object.fromEntries((modelJson.subscriptRanges || []).map(r => [r.id, r]));
  const out = [];

  for (const c of modelJson.constants || []) {
    if (!hasSubscripts(c)) {
      out.push(withBounds(withDescription({ id: c.id, baseId: c.id, name: c.name, kind: 'constant', value: Number(c.value ?? 0) }, c.description), c));
      continue;
    }
    const elements = elementsOfSubscripts(getSubscripts(c), rangeById);
    if (elements.length === 0) continue; // ranges deleted/empty — nothing addressable
    if (elements.length <= EXPAND_ELEMENT_LIMIT) {
      // One description per underlying variable, not per element — every
      // expanded element row shares the same parent `c.description`,
      // matching how `baseId` already ties them back to one variable.
      for (const e of elements) {
        out.push(withBounds(withDescription({ id: `${c.id}${OVERRIDE_ELEMENT_SEP}${e}`, baseId: c.id, name: `${c.name}[${e}]`, kind: 'constant', value: Number(c.value?.[e] ?? 0) }, c.elementDescriptions?.[e] ?? c.description), c, e));
      }
    } else {
      out.push(withBounds(withDescription({ id: c.id, baseId: c.id, name: `${c.name} (all ${elements.length} elements)`, kind: 'constant', value: Number(Object.values(c.value || {})[0] ?? 0), uniform: true, elementCount: elements.length }, c.description), c));
    }
  }

  for (const s of modelJson.stocks || []) {
    if (!hasSubscripts(s)) {
      out.push(withDescription({ id: s.id, baseId: s.id, name: s.name, kind: 'stock-initial', value: Number(s.initialEquation) || 0 }, s.description));
      continue;
    }
    const elements = elementsOfSubscripts(getSubscripts(s), rangeById);
    if (elements.length === 0) continue;
    if (elements.length <= EXPAND_ELEMENT_LIMIT) {
      for (const e of elements) {
        out.push(withDescription({ id: `${s.id}${OVERRIDE_ELEMENT_SEP}${e}`, baseId: s.id, name: `${s.name}[${e}]`, kind: 'stock-initial', value: Number(s.exceptEquations?.[e] ?? s.initialEquation) || 0 }, s.elementDescriptions?.[e] ?? s.description));
      }
    } else {
      out.push(withDescription({ id: s.id, baseId: s.id, name: `${s.name} (all ${elements.length} elements)`, kind: 'stock-initial', value: Number(s.initialEquation) || 0, uniform: true, elementCount: elements.length }, s.description));
    }
  }

  return out;
}
