// Renaming and removing a subscript ELEMENT, carried through the model.
//
// A subscript range is referenced by id, so renaming the range itself is
// safe. Its elements are not: an element's name is a key in several places,
// and editing the range's element list changed none of them —
//
//   - a subscripted constant's value map ({ East: 0.1, West: 0.2 }) — a
//     renamed element lost its value and silently defaulted to 0;
//   - per-element override equations (exceptEquations keys);
//   - indexed references in equations: Population[West];
//   - per-element override keys "<variableId>::<element>" — the Run tab's
//     hidden sliders here, and saved scenarios and the published simulator's
//     exposed parameters outside the model JSON (renameOverrideKeys).
//
// Composite keys (multi-dimensional variables: "East|Widget") are handled
// per position, using each variable's own subscript order, so an element
// is only renamed where it belongs to THIS range — another range with an
// element of the same name is left alone.
//
// Pure: no React, no Supabase.

import { findSubscriptIndexSpans, BARE_IDENT_RE } from './equations.js';
import { getSubscripts, elementsOfSubscripts } from './subscriptUtils.js';
import { OVERRIDE_ELEMENT_SEP, parseOverrideKey } from './applyOverrides.js';

const VARIABLE_LISTS = ['stocks', 'flows', 'auxiliaries', 'constants'];
const EQUATION_LISTS = [['stocks', 'initialEquation'], ['flows', 'equation'], ['auxiliaries', 'equation']];
const COMPOSITE_SEP = '|';

export class SubscriptElementError extends Error {}

// Why a name cannot be an element, or null when it can. An element is a key
// in composite keys ('|') and override keys ('::'), and an index token in
// equations, where a quote would end it.
export function elementNameProblem(range, name, { except } = {}) {
  const n = String(name ?? '');
  if (!n.trim()) return 'An element needs a name.';
  if (n !== n.trim()) return 'An element name cannot start or end with a space.';
  if (/[|",[\]]/.test(n) || n.includes(OVERRIDE_ELEMENT_SEP) || n.includes('!')) return 'An element name cannot contain | " , [ ] ! or ::.';
  if ((range?.elements || []).some(e => e === n && e !== except)) return `"${n}" is already an element of ${range.name || 'this range'}.`;
  return null;
}

// Renames `oldEl` to `newEl` at every position of a composite key that
// belongs to `rangeId` in a variable subscripted by `subscripts`.
function renameInKey(key, subscripts, rangeId, oldEl, newEl) {
  const parts = String(key).split(COMPOSITE_SEP);
  if (parts.length !== subscripts.length) return key;
  let changed = false;
  const next = parts.map((p, i) => {
    if (subscripts[i] === rangeId && p === oldEl) { changed = true; return newEl; }
    return p;
  });
  return changed ? next.join(COMPOSITE_SEP) : key;
}

function keyHasElement(key, subscripts, rangeId, el) {
  const parts = String(key).split(COMPOSITE_SEP);
  return parts.length === subscripts.length && parts.some((p, i) => subscripts[i] === rangeId && p === el);
}

function renameKeys(obj, subscripts, rangeId, oldEl, newEl) {
  if (!obj || typeof obj !== 'object') return obj;
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [renameInKey(k, subscripts, rangeId, oldEl, newEl), v]));
}

function dropKeys(obj, subscripts, rangeId, el) {
  if (!obj || typeof obj !== 'object') return obj;
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keyHasElement(k, subscripts, rangeId, el)));
}

// Variable name → its subscript range ids, for resolving which range an
// index position in an equation belongs to.
function subscriptsByName(model) {
  const map = new Map();
  for (const list of [...VARIABLE_LISTS, 'tableFunctions']) {
    for (const v of model[list] || []) map.set(v.name, getSubscripts(v));
  }
  return map;
}

// Rewrites the indices in one equation that name `oldEl` of `rangeId`.
function renameIndicesInEquation(text, byName, rangeId, oldEl, newEl) {
  const spans = findSubscriptIndexSpans(text).filter(sp => sp.value === oldEl && byName.get(sp.varName)?.[sp.position] === rangeId);
  if (!spans.length) return text;
  const replacement = BARE_IDENT_RE.test(newEl) ? newEl : `"${newEl}"`;
  let out = text;
  for (let i = spans.length - 1; i >= 0; i--) out = out.slice(0, spans[i].start) + replacement + out.slice(spans[i].end);
  return out;
}

function countIndices(text, byName, rangeId, el) {
  return findSubscriptIndexSpans(text).filter(sp => sp.value === el && byName.get(sp.varName)?.[sp.position] === rangeId).length;
}

/**
 * Renames an element of a subscript range everywhere in the model.
 * Returns { model, changes } — `changes` counts what was carried along.
 * Throws SubscriptElementError for an unknown range or element, or a new
 * name that cannot be used.
 */
export function renameSubscriptElement(model, rangeId, oldEl, newEl) {
  const range = (model.subscriptRanges || []).find(r => r.id === rangeId);
  if (!range) throw new SubscriptElementError(`There is no subscript range with id "${rangeId}".`);
  if (!(range.elements || []).includes(oldEl)) throw new SubscriptElementError(`"${oldEl}" is not an element of ${range.name}.`);
  if (newEl === oldEl) return { model, changes: { values: 0, overrides: 0, references: 0, overrideKeys: 0, backingLinks: 0 } };
  const problem = elementNameProblem(range, newEl, { except: oldEl });
  if (problem) throw new SubscriptElementError(problem);

  const changes = { values: 0, overrides: 0, references: 0, overrideKeys: 0, backingLinks: 0 };
  const byName = subscriptsByName(model);
  let next = {
    ...model,
    subscriptRanges: model.subscriptRanges.map(r => (r.id === rangeId ? { ...r, elements: r.elements.map(e => (e === oldEl ? newEl : e)) } : r)),
  };

  // Value maps and override keys of the variables subscripted by this range.
  for (const list of VARIABLE_LISTS) {
    next = {
      ...next,
      [list]: (next[list] || []).map(v => {
        const subs = getSubscripts(v);
        let out = v;
        if (subs.includes(rangeId)) {
          if (list === 'constants' && v.value && typeof v.value === 'object') {
            changes.values += Object.keys(v.value).filter(k => keyHasElement(k, subs, rangeId, oldEl)).length;
            out = { ...out, value: renameKeys(v.value, subs, rangeId, oldEl, newEl) };
          }
          if (v.exceptEquations) {
            changes.overrides += Object.keys(v.exceptEquations).filter(k => keyHasElement(k, subs, rangeId, oldEl)).length;
            out = { ...out, exceptEquations: renameKeys(out.exceptEquations, subs, rangeId, oldEl, newEl) };
          }
        }
        return out;
      }),
    };
  }

  // Indexed references in every equation, main and per-element.
  for (const [list, field] of EQUATION_LISTS) {
    next = {
      ...next,
      [list]: next[list].map(v => {
        const main = renameIndicesInEquation(v[field], byName, rangeId, oldEl, newEl);
        changes.references += countIndices(v[field], byName, rangeId, oldEl);
        if (!v.exceptEquations) return main === v[field] ? v : { ...v, [field]: main };
        const ex = Object.fromEntries(Object.entries(v.exceptEquations).map(([k, text]) => {
          changes.references += countIndices(text, byName, rangeId, oldEl);
          return [k, renameIndicesInEquation(text, byName, rangeId, oldEl, newEl)];
        }));
        return { ...v, [field]: main, exceptEquations: ex };
      }),
    };
  }

  // Evidence/assumption links that name this element (ADR-017).
  if (Array.isArray(next.backingLinks) && next.backingLinks.length > 0) {
    const subsById = new Map();
    for (const list of VARIABLE_LISTS) for (const v of next[list] || []) subsById.set(v.id, getSubscripts(v));
    next = {
      ...next,
      backingLinks: next.backingLinks.map(bl => {
        if (!bl.element) return bl;
        const subs = subsById.get(bl.targetId);
        if (!subs?.includes(rangeId)) return bl;
        const element = renameInKey(bl.element, subs, rangeId, oldEl, newEl);
        if (element === bl.element) return bl;
        changes.backingLinks++;
        return { ...bl, element };
      }),
    };
  }

  // Override keys stored in the model: the Run tab's hidden sliders.
  const hidden = next.experimentDefaults?.hiddenSliderParams;
  if (Array.isArray(hidden)) {
    const renamed = renameOverrideKeys(Object.fromEntries(hidden.map(k => [k, true])), next, rangeId, oldEl, newEl);
    changes.overrideKeys += hidden.filter(k => !(k in renamed)).length;
    next = { ...next, experimentDefaults: { ...next.experimentDefaults, hiddenSliderParams: Object.keys(renamed) } };
  }

  return { model: next, changes };
}

/**
 * Renames the element in per-element override keys ("<id>::<element>"),
 * as saved scenarios and the published simulator store them. `model` is
 * the model AFTER the rename (or before — only the variables' subscripts
 * are read). Keys for other variables, or other ranges, are unchanged.
 */
export function renameOverrideKeys(overrides, model, rangeId, oldEl, newEl) {
  const subsById = new Map();
  for (const list of VARIABLE_LISTS) for (const v of model[list] || []) subsById.set(v.id, getSubscripts(v));
  return Object.fromEntries(Object.entries(overrides || {}).map(([key, value]) => {
    const { id, element } = parseOverrideKey(key);
    if (!element) return [key, value];
    const subs = subsById.get(id);
    if (!subs?.includes(rangeId)) return [key, value];
    return [`${id}${OVERRIDE_ELEMENT_SEP}${renameInKey(element, subs, rangeId, oldEl, newEl)}`, value];
  }));
}

// The same, for a list of override keys (the published simulator's
// exposed parameters).
export function renameOverrideKeyList(keys, model, rangeId, oldEl, newEl) {
  return Object.keys(renameOverrideKeys(Object.fromEntries((keys || []).map(k => [k, true])), model, rangeId, oldEl, newEl));
}

/**
 * What removing an element would affect: equations that index it (they
 * would stop validating), and the values and overrides that would go with
 * it. { references: [{ name, count }], values, overrides }.
 */
export function planSubscriptElementRemoval(model, rangeId, el) {
  const byName = subscriptsByName(model);
  const references = [];
  for (const [list, field] of EQUATION_LISTS) {
    for (const v of model[list] || []) {
      const count = [v[field], ...Object.values(v.exceptEquations || {})].reduce((n, text) => n + countIndices(text, byName, rangeId, el), 0);
      if (count) references.push({ id: v.id, name: v.name, count });
    }
  }
  let values = 0;
  let overrides = 0;
  let backingLinks = 0;
  for (const list of VARIABLE_LISTS) {
    for (const v of model[list] || []) {
      const subs = getSubscripts(v);
      if (!subs.includes(rangeId)) continue;
      if (list === 'constants' && v.value && typeof v.value === 'object') values += Object.keys(v.value).filter(k => keyHasElement(k, subs, rangeId, el)).length;
      overrides += Object.keys(v.exceptEquations || {}).filter(k => keyHasElement(k, subs, rangeId, el)).length;
    }
  }
  for (const bl of model.backingLinks || []) {
    const v = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].find(x => x.id === bl.targetId);
    const subs = v ? getSubscripts(v) : [];
    if (subs.includes(rangeId) && bl.element && keyHasElement(bl.element, subs, rangeId, el)) backingLinks++;
  }
  return { references, values, overrides, backingLinks };
}

/**
 * Removes an element: from the range, and its values, overrides and hidden
 * slider keys. Equations that index it are left for the modeller to fix —
 * there is no safe automatic rewrite — and the validator flags them, so a
 * caller should show planSubscriptElementRemoval first.
 */
export function removeSubscriptElement(model, rangeId, el) {
  const range = (model.subscriptRanges || []).find(r => r.id === rangeId);
  if (!range || !(range.elements || []).includes(el)) return model;
  let next = { ...model, subscriptRanges: model.subscriptRanges.map(r => (r.id === rangeId ? { ...r, elements: r.elements.filter(e => e !== el) } : r)) };
  for (const list of VARIABLE_LISTS) {
    next = {
      ...next,
      [list]: (next[list] || []).map(v => {
        const subs = getSubscripts(v);
        if (!subs.includes(rangeId)) return v;
        let out = v;
        if (list === 'constants' && v.value && typeof v.value === 'object') out = { ...out, value: dropKeys(v.value, subs, rangeId, el) };
        if (v.exceptEquations) out = { ...out, exceptEquations: dropKeys(v.exceptEquations, subs, rangeId, el) };
        return out;
      }),
    };
  }
  // Evidence/assumption links that named this element go with it; the
  // record itself stays (W14 re-attachable), exactly like a detached link.
  if (Array.isArray(next.backingLinks) && next.backingLinks.length > 0) {
    const subsById = new Map();
    for (const list of VARIABLE_LISTS) for (const v of next[list] || []) subsById.set(v.id, getSubscripts(v));
    next = {
      ...next,
      backingLinks: next.backingLinks.filter(bl => {
        if (!bl.element) return true;
        const subs = subsById.get(bl.targetId);
        return !(subs?.includes(rangeId) && keyHasElement(bl.element, subs, rangeId, el));
      }),
    };
  }
  const hidden = next.experimentDefaults?.hiddenSliderParams;
  if (Array.isArray(hidden)) {
    const subsById = new Map();
    for (const list of VARIABLE_LISTS) for (const v of next[list] || []) subsById.set(v.id, getSubscripts(v));
    next = {
      ...next,
      experimentDefaults: {
        ...next.experimentDefaults,
        hiddenSliderParams: hidden.filter(k => {
          const { id, element } = parseOverrideKey(k);
          const subs = subsById.get(id);
          return !(element && subs && keyHasElement(element, subs, rangeId, el));
        }),
      },
    };
  }
  return next;
}

/**
 * What adding one or more elements would need before the model can run
 * cleanly: every subscripted constant gets a value for each new composite
 * element. Adding an element used to change only the range, so every
 * constant silently defaulted the new segment to 0 (W6).
 *
 * Returns { model, range, added, constants: [{ id, name, missing,
 * copyFrom }], missingCount }. `model` already has the extended range;
 * applyElementAddition fills the values. Throws SubscriptElementError for
 * an unknown range or an unusable/duplicate name.
 */
export function planElementAddition(model, rangeId, elements) {
  const range = (model.subscriptRanges || []).find(r => r.id === rangeId);
  if (!range) throw new SubscriptElementError(`There is no subscript range with id "${rangeId}".`);
  const names = (Array.isArray(elements) ? elements : [elements]).map(n => String(n)).filter(Boolean);
  if (names.length === 0) throw new SubscriptElementError('An element needs a name.');

  let nextRange = range;
  for (const name of names) {
    const problem = elementNameProblem(nextRange, name);
    if (problem) throw new SubscriptElementError(problem);
    nextRange = { ...nextRange, elements: [...nextRange.elements, name] };
  }

  const next = {
    ...model,
    subscriptRanges: model.subscriptRanges.map(r => (r.id === rangeId ? nextRange : r)),
  };
  const rangeById = Object.fromEntries(next.subscriptRanges.map(r => [r.id, r]));
  const constants = [];
  for (const c of next.constants || []) {
    const subs = getSubscripts(c);
    if (!subs.includes(rangeId)) continue;
    const allElements = elementsOfSubscripts(subs, rangeById);
    const missing = allElements.filter(e => c.value?.[e] === undefined);
    if (missing.length > 0) {
      constants.push({
        id: c.id,
        name: c.name,
        missing,
        // The first existing element is a sensible default to copy from;
        // the caller shows the choice, including "start at 0".
        copyFrom: range.elements[0] || null,
      });
    }
  }

  return {
    model: next,
    range: nextRange,
    added: names,
    constants,
    missingCount: constants.reduce((n, c) => n + c.missing.length, 0),
  };
}

/**
 * Fills the values planElementAddition found missing.
 *
 * `copyFrom` names an existing element to copy, position by position in a
 * multi-dimensional key; without one the new values start at 0. Returns
 * { model, filled }.
 */
export function applyElementAddition(plan, { copyFrom = null } = {}) {
  const missingById = new Map(plan.constants.map(c => [c.id, c.missing]));
  let filled = 0;
  const model = {
    ...plan.model,
    constants: (plan.model.constants || []).map(c => {
      const missing = missingById.get(c.id);
      if (!missing) return c;
      const subs = getSubscripts(c);
      const position = subs.indexOf(plan.range.id);
      const value = { ...(c.value && typeof c.value === 'object' ? c.value : {}) };
      for (const key of missing) {
        const parts = String(key).split(COMPOSITE_SEP);
        if (copyFrom !== null && position >= 0 && parts.length === subs.length) parts[position] = copyFrom;
        const source = value[parts.join(COMPOSITE_SEP)];
        value[key] = typeof source === 'number' && Number.isFinite(source) ? source : 0;
        filled++;
      }
      return { ...c, value };
    }),
  };
  return { model, filled };
}
