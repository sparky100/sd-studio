// What the read-only Parameters list can honestly say about a value.
//
// Three surfaces know three different things:
//   - the Run tab knows the values it just sent to the sliders;
//   - a scenario comparison knows each selected case's overrides;
//   - a saved run does NOT record the overrides it used, only the model it ran.
// So the labels are built per surface rather than from one guess. A saved run
// says "differs from the current model" — true, but not the same claim as "set
// by a slider".

import { listOverridableVariables } from '../../engine/applyOverrides.js';

// Values are floats that may have been through applyOverrides, so compare with
// a relative tolerance rather than string equality: 0.1 + 0.2 must not read as
// an override of 0.3.
function sameNumber(a, b) {
  if (typeof a !== 'number' || typeof b !== 'number') return a === b;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
  return Math.abs(a - b) <= Math.max(1e-9, Math.abs(a) * 1e-9, Math.abs(b) * 1e-9);
}

export function parameterValueMap(model) {
  const map = new Map();
  for (const p of listOverridableVariables(model || {})) map.set(p.id, p.value);
  return map;
}

// Parameter row ids whose value in `runModel` differs from `currentModel`.
// Row ids are the same on both sides (listOverridableVariables is
// deterministic), including `id::element` keys.
export function differingParameterIds(runModel, currentModel) {
  const run = parameterValueMap(runModel);
  const current = parameterValueMap(currentModel);
  const ids = new Set();
  for (const [id, value] of run) {
    if (!current.has(id) || !sameNumber(value, current.get(id))) ids.add(id);
  }
  for (const id of current.keys()) if (!run.has(id)) ids.add(id);
  return ids;
}

// The slider overrides that actually changed a value. LiveParameterSliders
// passes every slider's value on every drag, so marking the whole object would
// claim every parameter was overridden; only a value different from the model's
// own is.
export function overriddenParameterIds(model, overrides) {
  const base = parameterValueMap(model);
  const ids = new Set();
  for (const [id, value] of Object.entries(overrides || {})) {
    if (!base.has(id) || !sameNumber(Number(value), base.get(id))) ids.add(id);
  }
  return ids;
}

// A Map of row id -> label for the Parameters cards, or null when there is
// nothing to mark. `ids` may be a Set of ids or an iterable.
export function labelParameters(ids, label) {
  if (!ids) return null;
  const map = new Map();
  for (const id of ids) map.set(id, label);
  return map.size > 0 ? map : null;
}
