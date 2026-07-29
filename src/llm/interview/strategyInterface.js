// Shared shape + defaults for interview elicitation strategy modules.
// See docs/decisions/ADR-017-interview-elicitation.md.
//
// A strategy module (src/llm/interview/strategies/*.js) exports:
//   { id, label, buildTurnPrompt(sessionState, userAnswer), isConverged(sessionState), extractModel(sessionState) }
// buildTurnPrompt is the only genuinely strategy-specific piece — it's the
// prompt scaffold that makes reference-mode-first different from GMB
// causal-mapping. isConverged/extractModel are identical across strategies
// (the ExtractedState shape below is shared), so every strategy module
// re-exports the defaults here rather than reimplementing them.
//
// Each turn is one LLM call (not the four separate methods a technique-
// agnostic pseudocode interface might suggest) — see the response format
// documented in sharedInstructions.js — whose JSON response carries an
// "extractedDelta" (new/changed elements only, merged client-side via
// mergeExtractedStateDelta) plus the next question.

/**
 * @typedef {Object} ExtractedState
 * @property {Array<{id: string, name: string, type: 'exogenous'|'auxiliary'}>} variables
 *   Pre-formalization candidates. Promoted on extractModel(): 'auxiliary' → a
 *   real auxiliaries entry, 'exogenous' → a constants entry (see ADR-017).
 * @property {Array<{id: string, name: string}>} stocks
 * @property {Array<{id: string, name: string, sourceId: ?string, destId: ?string}>} flows
 * @property {Array<{id: string, fromId: string, toId: string, polarity: '+'|'-', delay?: 'none'|'short'|'long', confidence?: number, evidenceIds?: string[], assumptionIds?: string[]}>} causalLinks
 * @property {Array<{id: string, variableId: ?string, description: string, trendSketch: string, evidenceIds?: string[], assumptionIds?: string[]}>} referenceModes
 * @property {Array<{id: string, type: 'data'|'literature'|'expert_judgment'|'anecdote', description: string, source: string, strength: number, dateCaptured: string}>} evidence
 * @property {Array<{id: string, text: string, contested: boolean, confidence: number, affects: string[]}>} assumptions
 * @property {Array<{id: string, text: string}>} openQuestions
 */

/**
 * @typedef {Object} SessionState
 * @property {Array<{role: 'user'|'assistant', content: string}>} transcript
 * @property {ExtractedState} extractedState
 * @property {number[]} recentDeltaSizes - count of new/changed elements per
 *   recent turn, most recent last (maintained by the caller, e.g.
 *   InterviewDesigner.jsx, via mergeExtractedStateDelta's returned deltaSize)
 */

export const STRATEGY_IDS = Object.freeze({
  REFERENCE_MODE_FIRST: 'reference_mode_first',
  CAUSAL_MAPPING: 'causal_mapping',
  STRUCTURAL_ICEBERG: 'structural_iceberg',
});

const EXTRACTED_STATE_LIST_KEYS = [
  'variables', 'stocks', 'flows', 'causalLinks',
  'referenceModes', 'evidence', 'assumptions', 'openQuestions',
];

export function emptyExtractedState() {
  return {
    variables: [], stocks: [], flows: [], causalLinks: [],
    referenceModes: [], evidence: [], assumptions: [], openQuestions: [],
  };
}

// Merges a turn's extractedDelta into the accumulated ExtractedState.
// A delta item with an id matching an existing item replaces it in place
// (correction); a new id is appended. Returns the merged state plus how
// many items were touched, for the caller to feed into recentDeltaSizes.
export function mergeExtractedStateDelta(current, delta) {
  const merged = { ...emptyExtractedState(), ...(current || {}) };
  let deltaSize = 0;
  for (const key of EXTRACTED_STATE_LIST_KEYS) {
    const items = delta?.[key];
    if (!Array.isArray(items) || items.length === 0) continue;
    const byId = new Map((merged[key] || []).map(item => [item.id, item]));
    for (const item of items) {
      if (!item?.id) continue;
      byId.set(item.id, item);
      deltaSize++;
    }
    merged[key] = [...byId.values()];
  }
  return { state: merged, deltaSize };
}

// Convergence = the last 3 turns each contributed zero new/changed elements
// — "diminishing new elements per turn, not a fixed question count," per
// the proposal. Requires at least 3 turns of history so a session can't
// converge before it's meaningfully started.
const CONVERGED_STREAK = 3;
export function defaultIsConverged(sessionState) {
  const recent = sessionState?.recentDeltaSizes || [];
  if (recent.length < CONVERGED_STREAK) return false;
  return recent.slice(-CONVERGED_STREAK).every(n => n === 0);
}

// Maps accumulated ExtractedState onto the promotable subset of the live
// Loop model schema. This produces a structural skeleton — stocks/flows
// without equations, causal links with evidence/assumption backing — not a
// simulate-ready model; equations still get written in Draw/Define/Describe
// afterward, same as sketching a CLD before formalizing has always worked
// in this app (see equationCausalLinks.js's own framing).
export function defaultExtractModel(sessionState) {
  const s = sessionState?.extractedState || emptyExtractedState();

  const stocks = (s.stocks || []).map(v => ({
    id: v.id, name: v.name, units: v.units || '',
    initialEquation: v.initialEquation || '0', nonNegative: false,
    description: v.description || '',
  }));
  const flows = (s.flows || []).map(v => ({
    id: v.id, name: v.name, units: v.units || '', equation: v.equation || '0',
    sourceStockId: v.sourceId || null, destStockId: v.destId || null, biflow: false,
  }));
  const auxiliaries = (s.variables || [])
    .filter(v => v.type === 'auxiliary')
    .map(v => ({ id: v.id, name: v.name, units: v.units || '', equation: v.equation || '0', description: v.description || '' }));
  const constants = (s.variables || [])
    .filter(v => v.type === 'exogenous')
    .map(v => ({ id: v.id, name: v.name, units: v.units || '', value: v.value ?? 0, description: v.description || '' }));

  return {
    stocks, flows, auxiliaries, constants,
    causalLinks: s.causalLinks || [],
    referenceModes: s.referenceModes || [],
    evidence: s.evidence || [],
    assumptions: s.assumptions || [],
    openQuestions: s.openQuestions || [],
  };
}

// Promoting a draft (from extractModel) into an existing model is additive
// — merge, not replace, unlike Describe mode's full-model regeneration —
// since Interview is a separate authoring tab and shouldn't blow away
// whatever's already drawn. But the draft's ids came from the interview
// session's own id space, generated independently of the live model's, so a
// raw concatenation risks silent id collisions (nothing in validateModel
// checks for duplicate ids). This assigns every draft element a fresh id
// and rewrites every cross-reference (sourceStockId/destStockId, causal
// link fromId/toId, evidenceIds/assumptionIds, referenceMode.variableId,
// assumption.affects) to match, so the draft is always safe to concatenate
// onto a live model afterward.
function freshId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function remapDraftIds(draft) {
  const idMap = new Map();
  const remap = (kind, items) => items.map(item => {
    const id = freshId(kind);
    idMap.set(item.id, id);
    return { ...item, id };
  });
  const via = id => (id == null ? id : (idMap.get(id) ?? id));
  const viaList = ids => (ids || []).map(via);

  const stocks = remap('stock', draft.stocks || []);
  const auxiliaries = remap('aux', draft.auxiliaries || []);
  const constants = remap('const', draft.constants || []);
  const evidence = remap('ev', draft.evidence || []);
  const assumptions = remap('as', draft.assumptions || []);
  const referenceModes = remap('rm', draft.referenceModes || []);
  const openQuestions = remap('oq', draft.openQuestions || []);
  // flows and causalLinks reference other elements' ids, so remap them last
  // (after idMap is fully populated by everything they might point to).
  const flows = remap('flow', draft.flows || []).map(f => ({
    ...f, sourceStockId: via(f.sourceStockId), destStockId: via(f.destStockId),
  }));
  const causalLinks = remap('cl', draft.causalLinks || []).map(l => ({
    ...l, fromId: via(l.fromId), toId: via(l.toId),
    evidenceIds: viaList(l.evidenceIds), assumptionIds: viaList(l.assumptionIds),
  }));
  for (const r of referenceModes) {
    r.variableId = via(r.variableId);
    r.evidenceIds = viaList(r.evidenceIds);
    r.assumptionIds = viaList(r.assumptionIds);
  }
  for (const a of assumptions) a.affects = viaList(a.affects);

  return { stocks, flows, auxiliaries, constants, causalLinks, referenceModes, evidence, assumptions, openQuestions };
}
