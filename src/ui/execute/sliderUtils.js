// Pure helpers for the live parameter sliders — extracted so they can be
// unit-tested without any DOM or Supabase dependency.

import { listOverridableVariables } from '../../engine/applyOverrides.js';

// The parameters that actually get a slider: constants only (a stock initial
// condition is not a slider), minus the ones the author hid in Run → Settings.
// An explicit `includeIds` replaces the hidden list — the published simulator's
// owner-chosen set. Shared with ResultsParametersSection so "has a slider" is
// decided in one place, not guessed.
export function sliderParameters(model, { includeIds = null } = {}) {
  const hidden = new Set(model?.experimentDefaults?.hiddenSliderParams || []);
  return listOverridableVariables(model || {}).filter(p => {
    if (p.kind !== 'constant') return false;
    if (includeIds) return includeIds.has(p.id);
    return !hidden.has(p.id);
  });
}

// The DOM id of one parameter's slider row. "Go to slider" on the read-only
// Parameters list scrolls to it; a row id is enough (the range/checkbox input
// inside is focused by the caller).
export function sliderRowId(id) {
  return `sd-slider-${id}`;
}

export function computeSliderRange(param) {
  if (param.min != null && param.max != null && param.min < param.max) {
    return { min: param.min, max: param.max };
  }
  const v = param.value ?? 0;
  if (v === 0) return { min: 0, max: 10 };
  const half = Math.abs(v) * 0.5;
  return { min: v - half, max: v + half };
}

// Groups items (slider parameters, output variables) by sub-model, in the
// model's sub-model order, A–Z inside each group, unassigned last. Without
// this the Run settings and slider lists followed creation order, which reads
// as random in a large model. A model with no sub-models gets one unnamed
// group, still A–Z. `subModelIdOf(item)` says which sub-model an item is in.
export function groupBySubModel(items, model, subModelIdOf) {
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const subModels = model.subModels || [];
  const groups = subModels.map(s => ({ id: s.id, name: s.name, items: [] }));
  const index = Object.fromEntries(groups.map(g => [g.id, g]));
  const other = { id: null, name: subModels.length ? 'Not in a sub-model' : null, items: [] };
  for (const item of items) (index[subModelIdOf(item)] || other).items.push(item);
  return [...groups, other].filter(g => g.items.length > 0).map(g => ({ ...g, items: [...g.items].sort(byName) }));
}

// Slider parameters grouped by their constant's sub-model. Expanded
// subscript rows follow their base constant via `baseId`.
export function groupSliderParams(params, model) {
  const subModelOf = Object.fromEntries((model.constants || []).map(c => [c.id, c.subModelId || null]));
  return groupBySubModel(params, model, p => subModelOf[p.baseId || p.id]);
}

// The published page's split: the model's own levers the visitor can move,
// and the scenario conditions (a shock, a cold snap, an intake). The model
// marks each one in its description ("Lever." or "Scenario."), so the split
// follows the author's words. Within each group the author's order holds.
export function leverGroups(params) {
  const isScenario = p => /^Scenario\./.test(p.description || '');
  const groups = [
    { id: 'levers', name: 'Your levers', items: params.filter(p => !isScenario(p)) },
    { id: 'scenarios', name: 'Scenario conditions', items: params.filter(isScenario) },
  ];
  return groups.filter(g => g.items.length > 0);
}
