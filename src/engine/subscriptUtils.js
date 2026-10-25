// Multi-dimensional subscript helpers — see docs/decisions/ADR-004-subscripts.md
// and Phase 3 of the engine-expansion plan.
//
// Single source of truth for reading/comparing a variable's subscript
// dimensions, so the "falsy-check-on-an-array" and "which comparison needs
// to be order-sensitive" traps only need to be gotten right once, here,
// rather than at every call site that used to write `if (!v.subscript)`.
//
// Schema: a variable may carry EITHER the legacy singular `subscript:
// rangeId` (pre-Phase-3 models, and every 1-dimensional variable going
// forward — the UI dual-writes both fields for the single-dimension case)
// OR the new plural `subscripts: rangeId[]` (2+ dimensions only ever use
// this — there's no singular field that could represent them). getSubscripts
// is the ONLY sanctioned way to read either shape; nothing outside this file
// should read `.subscript`/`.subscripts` directly.

// Normalizes either shape to a canonical ordered array. `[]` for a scalar
// (non-subscripted) variable — never undefined/null, so callers can always
// call .length/.join/… on the result without a separate existence check.
export function getSubscripts(v) {
  if (v?.subscripts?.length) return v.subscripts;
  if (v?.subscript) return [v.subscript];
  return [];
}

export function hasSubscripts(v) {
  return getSubscripts(v).length > 0;
}

// Order-INSENSITIVE set equality — used only for the flow/stock CONNECTION
// compatibility check, where dimensional shape (which ranges are involved),
// not declaration order, is what determines whether a flow can legally move
// material into/out of a stock.
export function subscriptsEqual(a, b) {
  if (a.length !== b.length) return false;
  const sa = new Set(a);
  for (const id of b) if (!sa.has(id)) return false;
  return true;
}

// Order-SENSITIVE array equality — used for same-context bare-reference
// resolution (integrator.js's buildElementScope) and the validator's strict
// bare-reference rule. A bare reference is only ever valid when the target
// is subscripted on EXACTLY the owner's dimensions in EXACTLY the owner's
// declared order; anything else (including a same-set-different-order or a
// subset case) must be indexed explicitly — the locked "strict, no
// auto-broadcast" decision. This intentionally does not attempt to
// decompose/reindex a composite key across differing declaration orders:
// requiring exact order for same-context resolution is well within the
// "strict" semantics already agreed, and materially simpler than a
// decompose/recompose scheme for a case the locked decision doesn't
// actually call for.
export function subscriptsEqualOrdered(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// Composite element key: values joined by '|'. For a length-1 array this is
// byte-identical to today's bare element name (no pipe) — the existing
// single-dimension behavior falls out for free rather than as a special case.
export function composeElementKey(values) {
  return values.join('|');
}

// A composite element as a reader sees it: "East" or "East, Widget".
// The key itself stays the '|'-joined form everywhere it is stored or
// compared; only labels go through here.
export function elementLabel(element) {
  return String(element ?? '').split('|').join(', ');
}

// A constant's value as a person reads it. A subscripted constant's value is
// a per-element map; read it out per element rather than coercing the object
// to "[object Object]". The one rendering used by the Inspector's explanation
// and peek, the documentation, and the canvas tooltip.
export function constantValueText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'object') return String(value);
  return Object.entries(value)
    .map(([element, v]) => `${elementLabel(element)}: ${v}`)
    .join('; ');
}

// A variable's name at one element: "Customers[East]", or the plain name
// for a scalar / whole-variable reference.
export function elementVariableName(name, element) {
  return element ? `${name}[${elementLabel(element)}]` : name;
}

// Every (composite) element of one variable, in its own declared order.
// `rangeById` is the { [rangeId]: { elements } } map callers already build.
export function elementsOfVariable(v, rangeById) {
  return elementsOfSubscripts(getSubscripts(v), rangeById);
}

// Cartesian product of every range's elements, across `subscriptIds` IN THE
// GIVEN ORDER, as composite keys. rangeById: { [rangeId]: { elements: [...] } }.
// elementsOfSubscripts([rangeId], rangeById) === rangeById[rangeId].elements
// (no pipes) — the single-dimension case, unchanged.
export function elementsOfSubscripts(subscriptIds, rangeById) {
  if (subscriptIds.length === 0) return [];
  let combos = [[]];
  for (const rangeId of subscriptIds) {
    const elements = rangeById[rangeId]?.elements || [];
    const next = [];
    for (const combo of combos) {
      for (const el of elements) next.push([...combo, el]);
    }
    combos = next;
  }
  return combos.map(composeElementKey);
}
