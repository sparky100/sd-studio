// C6 (streams C, "saved layered views"): one-click view presets for the
// canvas. A preset is only a set of existing view preferences (the same ones
// the View menu toggles), so it never edits the model and every preset
// persists through viewPrefsKey like any manual change. Pure module, no
// React/DOM, same convention as loopEdgeFilter.js.

export const ALL_KINDS = ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction'];

// The layered views a reader moves through: all of it, the backbone alone,
// and one sub-model with the rest hidden. Hidden sub-models take their
// members with them, and the links that cross into them go too.
export function viewPresetState(preset, { subModelIds = [], subModelId = null } = {}) {
  const base = { structureView: false, visibleTypes: [...ALL_KINDS], showCausalLinks: true, flattenSubModels: false, hiddenSubModelIds: [], hiddenElementIds: [] };
  if (preset === 'stocksFlows') return { ...base, structureView: true, showCausalLinks: false };
  if (preset === 'oneSubModel' && subModelId) {
    // null is the existing unassigned membership bucket, not a model id.
    return { ...base, hiddenSubModelIds: [...new Set([...subModelIds, null])].filter(id => id !== subModelId) };
  }
  return base; // 'everything'
}

// The labels the View menu shows, in order.
export function viewPresetLabel(preset, subModelName = '') {
  if (preset === 'stocksFlows') return 'Stocks and flows only';
  if (preset === 'oneSubModel') return `Only ${subModelName || 'this sub-model'}`;
  return 'Everything';
}
