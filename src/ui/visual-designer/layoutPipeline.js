// The SD-aware layout pipeline (ADR-030) — shared by every place a model
// needs the same INTERNAL layout the manual "⇄ Auto" button produces
// (VisualDesigner.jsx's handleSDAwareLayout, which now delegates its own
// body here) and every place a model can enter the app with no usable
// layout of its own (paste/file/XMILE import, templates, the AI/interview
// designers, opening a legacy model — see ensureImportedModelLayout below
// and its call sites). Batch 13 adds balanced visible-container placement
// only for genuinely new multi-sub-model layouts. Saved/partial layouts stay
// protected. Ordinary tidy and scoped resets retain their established behaviour;
// whole-diagram Reset all also offers balanced packing as an explicit opt-in.
// Making "import/open internals == button internals" true
// BY CONSTRUCTION (one function, one caller list) is the fix for the
// defect this ADR reports: an imported model previously ran a completely
// different, older engine (autoLayout.js's flat dagre, via
// backfillGraphPositions) that looks nothing like what the button
// produces, and skipped it entirely whenever the import already carried
// ANY coordinates — including an all-identical/all-zero map, which reads
// to a user as "the layout didn't happen."
//
// Pure module, no React/DOM dependency — same convention as laneLayout.js/
// satellites.js. Every real per-node dimension (measured
// sizes, satellite classification) still only exists once a model has
// actually mounted in VisualDesigner.jsx, so an import-time call here
// necessarily falls back to NODE_SHAPES defaults and no measured sizes —
// exactly the same fallback laneLayout.js already uses for any node it
// hasn't seen rendered yet.

import { classifySatelliteConstants } from './satellites.js';
import { computeSDAwareLayout } from './laneLayout.js';
import { backfillGraphPositions } from './autoLayout.js';
import { avoidPinnedObstacles, modelLayoutNodes } from './fixedObstacles.js';
import { balanceInitialSubModels } from './initialSubModelLayout.js';

const VARIABLE_LIST_KEYS = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];

// Runs the exact sequence handleSDAwareLayout (VisualDesigner.jsx) always
// has: classify satellites -> compute the lane layout -> merge over
// whatever positions already existed. Layout never creates ghosts.
// Returns { positions, mergedNodes } —
// `positions` is the raw freshly-computed subset (so a caller updating
// live React Flow node state can tell which nodes actually moved, same
// as handleSDAwareLayout's own setNodes always has); `mergedNodes` is
// that subset merged over model.graph.nodes, ready to write straight into
// a model patch. The caller (VisualDesigner.jsx's onChange-driven update,
// or one of the import call sites below building a model.graph patch
// directly) decides how to apply it; this function never touches React
// state or fires a callback itself.
export function runSDAwareLayoutPipeline(model, {
  pinnedIds = new Set(model.graph?.pinnedIds || []),
  measuredSizeByNodeId = null,
  existingPositions,
  onlySubModelId,
  anchorIds = null,
} = {}) {
  const satelliteByConstantId = classifySatelliteConstants(model);
  const positions = computeSDAwareLayout(model, {
    pinnedIds,
    measuredSizeByNodeId,
    satelliteByConstantId,
    existingPositions: existingPositions ?? (model.graph?.nodes || {}),
    onlySubModelId,
    anchorIds,
  });
  const mergedNodes = { ...(model.graph?.nodes || {}), ...positions };
  return { positions, mergedNodes };
}

// "Does this model already have a layout worth keeping?" — the gate
// between the two very different things an import/open can need:
//   - NOTHING positioned at all (a template — every built-in one ships
//     with graph.nodes: {} — or a fresh LLM/interview draft) needs the
//     full pipeline above, the SAME engine the manual button uses, not
//     backfillGraphPositions' older flat-dagre fallback (the original
//     "import layout != button layout" defect this ADR fixes).
//   - SOME variables positioned, some not (the ordinary steady-state case:
//     a model with a real layout that just grew a new variable since) is
//     left ALONE beyond backfillGraphPositions' existing per-id fill for
//     whatever's missing — every already-positioned variable keeps its
//     EXACT position, never silently relaid-out just because a sibling
//     happened to be new. This is unchanged from before this ADR.
//   - EVERY variable technically has a coordinate entry, but they're
//     DEGENERATE — all identical (most commonly all (0,0), e.g. paste of
//     raw LLM output that didn't bother with positions, or a hand-built
//     JSON someone wrote without a layout in mind) — needs the full
//     pipeline too, same as the empty case: backfillGraphPositions' own
//     "nothing missing" check would otherwise return this model UNCHANGED,
//     which is exactly the "auto-layout silently didn't happen on paste"
//     bug report this ADR exists to fix.
//
// A single "at least half positioned" ratio can't distinguish the middle
// case (some missing, keep the rest untouched) from the degenerate case
// (nothing missing, but worthless) — hence three explicit outcomes, not
// one threshold.
export function hasMeaningfulLayout(model) {
  const vars = VARIABLE_LIST_KEYS.flatMap(key => (model[key] || []).map(v => v.id));
  if (vars.length === 0) return true; // nothing to lay out -- vacuously "fine as is"
  const nodes = model.graph?.nodes || {};
  const positioned = vars.filter(id => {
    const p = nodes[id];
    return p && Number.isFinite(p.x) && Number.isFinite(p.y);
  });
  if (positioned.length === 0) return false; // nothing at all -- full pipeline
  if (positioned.length < vars.length) return true; // partial -- preserve what's there, gently backfill the rest
  if (vars.length === 1) return true; // can't judge "spread" from a single point
  // Coincidence alone is not permission to overwrite existing pins or ghost
  // placements. Keep these conservatively, without inferring their provenance.
  if ((model.graph?.pinnedIds || []).some(id => positioned.includes(id)) || (model.graph?.ghosts || []).length > 0) return true;
  const distinct = new Set(positioned.map(id => `${nodes[id].x},${nodes[id].y}`));
  return distinct.size >= 2; // fully positioned but every entry identical -- degenerate
}

// The single entry point every import/open call site uses (see this
// module's own header comment for the full list). Delegates to whichever
// of the two paths above actually fits the model it's given, and always
// returns a full model object (never just a positions map) so every call
// site can treat this the same way it already treated
// backfillGraphPositions -- a drop-in replacement, not a new shape to
// thread through.
export function ensureImportedModelLayout(model, layoutOptions = {}) {
  if (hasMeaningfulLayout(model)) {
    const filled = backfillGraphPositions(model);
    const pins = new Set(model.graph?.pinnedIds || []);
    if (filled === model || !pins.size) return applyDefaultCollapse(filled);
    const missing = Object.fromEntries(Object.entries(filled.graph.nodes).filter(([id]) => !model.graph?.nodes?.[id]));
    const moved = avoidPinnedObstacles(missing, modelLayoutNodes(filled), pins);
    return applyDefaultCollapse({ ...filled, graph: { ...filled.graph, nodes: { ...filled.graph.nodes, ...moved } } });
  }
  const { mergedNodes } = runSDAwareLayoutPipeline(model);
  const laidOut = applyDefaultCollapse({
    ...model,
    graph: {
      ...(model.graph || {}),
      nodes: mergedNodes,
    },
  });
  const nodes = balanceInitialSubModels(laidOut, layoutOptions);
  return nodes === laidOut.graph.nodes ? laidOut : { ...laidOut, graph: { ...laidOut.graph, nodes } };
}

// C1 (streams D/C, "default collapse for large models"): a model at or
// over this many variables, with at least two sub-models, opens with every
// sub-model collapsed to its container, so the first view is an overview
// rather than every variable at once. Drilling in is the existing expand
// action on a container.
export const DEFAULT_COLLAPSE_MIN_VARIABLES = 60;

// Applied once, to a model with no sub-model layout state at all. Any entry
// in graph.subModelLayout (even {collapsed:false}) means the user has already
// arranged the containers, so it is kept as it is.
export function applyDefaultCollapse(model) {
  const subModels = model.subModels || [];
  const hasLayoutState = Object.keys(model.graph?.subModelLayout || {}).length > 0;
  if (subModels.length < 2 || hasLayoutState) return model;
  const variableCount = VARIABLE_LIST_KEYS.reduce((sum, key) => sum + (model[key] || []).length, 0);
  if (variableCount < DEFAULT_COLLAPSE_MIN_VARIABLES) return model;
  const subModelLayout = Object.fromEntries(subModels.map(sm => [sm.id, { collapsed: true }]));
  return { ...model, graph: { ...(model.graph || {}), subModelLayout } };
}
