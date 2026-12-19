import { consumeLoopNameChanges, rebaseLoopNames } from '../../engine/loopPaths.js';
import { normalizeSubModels } from '../../engine/modelNormalize.js';
import { backfillCausalLinks } from './equationCausalLinks.js';
import { backfillDataBackingLinks } from '../../engine/dataBacking.js';
import { ensureImportedModelLayout } from '../visual-designer/layoutPipeline.js';

// The single preparation step every model created from existing content
// goes through — a JSON file/paste import, an XMILE import, or a reference
// template. Kept as one pure function (rather than inline at each of
// ModelLibrary.jsx's create call sites) so "an imported model is always
// normalized, always has its causal links backfilled, and always opens on a
// real layout" is one guarantee in one place instead of four call sites that
// have to remember all three steps.
//
// Order matters: causal links are backfilled BEFORE positions, because
// backfillGraphPositions feeds the causal-link topology to dagre (weighted
// below stock/flow pipes) — laying out first would place every auxiliary
// and constant without knowing what it feeds.
//
// Each step is individually a no-op when there's nothing to do:
//  - normalizeSubModels is idempotent (see modelNormalize.js), so a model
//    that's already on the subModels schema passes through untouched;
//  - backfillCausalLinks only adds links implied by equations that aren't
//    already recorded;
//  - ensureImportedModelLayout (layoutPipeline.js, ADR-030) leaves a model
//    that already has a real, meaningful layout untouched (an XMILE
//    <view>'s x/y, a template's own hand-tuned layout) beyond backfilling
//    the odd missing position — a model with a complete layout comes back
//    unchanged. Anything else (no positions at all, or a degenerate map —
//    every entry at the same point, e.g. raw LLM output pasted verbatim)
//    reuses the manual tidy's SD-aware internal layout, then balances the
//    visible sub-model footprints (Batch 13). layoutOptions can supply the
//    available canvas aspect ratio; headless callers use a stable default.
//
// Why the position step matters: without it, every variable with no
// graph.nodes entry falls through to buildGraphFromModel's autoPosition()
// fallback, which places nodes purely by each one's index within its own
// kind list, with no coordination between kinds — a flow and the stock it
// feeds routinely land on top of each other. An imported model would open
// as an unreadable pile the user has to untangle by hand before they can
// even read their own diagram.
export function prepareNewModelJson(modelJson, layoutOptions = {}) {
  if (!modelJson) return undefined;
  const base = normalizeSubModels(modelJson);
  // DATA(series) backs its variable with the series' evidence record.
  const dataBacking = backfillDataBackingLinks(base);
  const normalized = dataBacking === (base.backingLinks || []) ? base : { ...base, backingLinks: dataBacking };
  const withLinks = { ...normalized, causalLinks: backfillCausalLinks(normalized) };
  return ensureImportedModelLayout(consumeLoopNameChanges(rebaseLoopNames(normalized, withLinks), normalized), layoutOptions);
}
