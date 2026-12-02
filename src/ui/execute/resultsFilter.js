// The results views' filter: name, sub-model and kind.
//
// One rule for the chart grid, the Data table and the financial table, so a
// filtered screen cannot show a chart the table does not. Kept pure (no React)
// so it can be tested without a browser; the filter bar owns the inputs.
//
// This is NOT the Output Variables curation (Run → Settings): that decides
// what a run records and what all series start shown. This only narrows what is
// on screen right now, and clearing it brings everything back.

import { normaliseSearch } from './variableFilter.js';
import { subModelIdFor } from './resultsSeries.js';

export const KIND_FILTERS = [
  { id: 'all', label: 'All kinds' },
  { id: 'stock', label: 'Stocks' },
  { id: 'flow', label: 'Flows' },
  { id: 'auxiliary', label: 'Calculations' },
];

// The kind of a recorded variable, or null for an id the model no longer has
// (an old run whose variable has since been renamed). A null kind is shown
// under "All kinds" and excluded by any specific kind, which is honest: we
// cannot claim to know what it is.
export function kindOfVariable(id, model) {
  if ((model?.stocks || []).some(v => v.id === id)) return 'stock';
  if ((model?.flows || []).some(v => v.id === id)) return 'flow';
  if ((model?.auxiliaries || []).some(v => v.id === id)) return 'auxiliary';
  return null;
}

// The sub-model options that actually occur in this list, in the model's own
// order, plus "Not in a sub-model" only when something is unassigned. A model
// with no sub-models gets only "All sub-models", so the select is not offered.
export function subModelChoicesFor(seriesList, model) {
  const subModels = model?.subModels || model?.sectors || [];
  if (subModels.length === 0) return [];
  const present = new Set();
  let hasUnassigned = false;
  for (const s of seriesList || []) {
    const id = subModelIdFor(s.id, model);
    if (id && subModels.some(sm => sm.id === id)) present.add(id);
    else hasUnassigned = true;
  }
  return [
    ...subModels.filter(sm => present.has(sm.id)).map(sm => ({ id: sm.id, label: sm.name })),
    ...(hasUnassigned ? [{ id: 'none', label: 'Not in a sub-model' }] : []),
  ];
}

// `subModelId === 'all'` and `kind === 'all'` mean no narrowing. An unknown
// value behaves as "all" for the same reason variableFilter.js's does: a stale
// setting must never empty the screen.
export function matchesResultFilter(series, model, { query = '', subModelId = 'all', kind = 'all' } = {}) {
  if (kind !== 'all' && kindOfVariable(series.id, model) !== kind) return false;
  if (subModelId !== 'all') {
    const id = subModelIdFor(series.id, model);
    if (subModelId === 'none' ? id != null : id !== subModelId) return false;
  }
  const q = normaliseSearch(query);
  if (!q) return true;
  return normaliseSearch(series.label).includes(q) || normaliseSearch(series.id).includes(q);
}

export function filterSeries(seriesList, model, options) {
  return (seriesList || []).filter(series => matchesResultFilter(series, model, options));
}

export function isFilterActive({ query = '', subModelId = 'all', kind = 'all' } = {}) {
  return !!normaliseSearch(query) || subModelId !== 'all' || kind !== 'all';
}
