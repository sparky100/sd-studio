// Single source of truth for "patch one field on one model item" — pulled
// out of FormsEditor.jsx's handleUpdate so the Table view can commit an
// inline edit the exact same way Define does (rename propagation, causal
// link sync) instead of re-implementing it.

import { syncCausalLinksForEquation } from '../shared/equationCausalLinks.js';
import { syncDataBackingLinks } from '../../engine/dataBacking.js';
import { renameVariableEverywhere } from '../../engine/variableUsage.js';

// Bridges each tab's plural list-key to the model's actual array field.
// The 'sectors' tab key is UI-only vocabulary carried over from before
// ADR-024 — it still maps to the model's 'subModels' array (the sectors →
// sub-models upgrade), same as NODE_LABELS.sector's display text changing
// without its object key changing (see shared/nodeLabels.js's comment).
export const LIST_KEY = {
  stocks: 'stocks', flows: 'flows', auxiliaries: 'auxiliaries',
  constants: 'constants', tableFunctions: 'tableFunctions',
  subscripts: 'subscriptRanges', sectors: 'subModels',
};

// Tabs whose items are real model variables (as opposed to subscript
// ranges/sub-models, which also have a `.name` field but aren't scanned by
// variableUsage.js) — renaming one of these needs renameVariableEverywhere
// below, not a bare patch merge, or every equation referencing the old name
// silently orphans.
export const VARIABLE_TABS = new Set(['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']);

// Applies `patch` to the item `id` in list `key` and returns the new model —
// a rename goes through renameVariableEverywhere (propagates to every
// equation referencing the old name); an equation/initialEquation edit also
// re-syncs causal links, same as editing that field in Define.
export function updateVariableField(model, key, id, patch) {
  if (patch.name !== undefined && VARIABLE_TABS.has(key)) {
    return renameVariableEverywhere(model, id, patch.name);
  }
  let newModel = { ...model, [LIST_KEY[key]]: (model[LIST_KEY[key]] || []).map(v => v.id === id ? { ...v, ...patch } : v) };
  const eqText = patch.equation !== undefined ? patch.equation : patch.initialEquation;
  if (eqText !== undefined) {
    newModel = { ...newModel, causalLinks: syncCausalLinksForEquation(newModel, id, eqText) };
    // DATA(series) backs the variable with the series' evidence record.
    const backing = syncDataBackingLinks(newModel, id, eqText);
    if (backing !== (newModel.backingLinks || [])) newModel = { ...newModel, backingLinks: backing };
  }
  return newModel;
}
