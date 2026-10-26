// Prompt fragments shared by every interview strategy — evidence/assumption
// capture and the per-turn response contract are explicitly "not strategy-
// specific" per the design, so they live here once rather than being
// duplicated (and drifting) across strategies/*.js.
//
// Scope: conversational "how do you know?" capture is limited to causal
// links and reference modes — the two element types actually elicited
// through dialogue. Stocks/flows/variables/feedback loops are annotatable
// manually via the canvas Inspector once the model is live, never
// proactively probed mid-interview. See
// docs/decisions/ADR-017-interview-elicitation.md.

// Exploratory modelling is the default. Evidence is optional, never a gate
// on extracting, promoting or running a provisional model. The user can
// explicitly request more rigorous evidence capture during the interview.
export function evidenceAssumptionInstructions() {
  return `EVIDENCE & ASSUMPTIONS — PROTOTYPE FIRST:
- This is a modelling interview, not autonomous research. By default, help the person explore their ideas quickly. Do NOT search for sources, conduct research, demand proof, or interrupt each causal claim with "how do you know?". Never imply a fully evidenced model is required to continue.
- Capture causal links, reference modes and plausible hypotheses even when they have no source. A missing backing link is allowed in exploratory models; do not create filler evidence or assumption records just to achieve coverage.
- When the person spontaneously provides a verifiable source or explicitly asks for evidence capture, create an "evidence" record ({id, type: "data"|"literature"|"expert_judgment"|"anecdote", description, source, strength (0-1), dateCaptured: today's date if unstated}) and add a "backingLinks" entry: {id, recordType: "evidence", recordId: <the evidence id>, targetType: "causal_link"|"reference_mode", targetId: <the element's id>}. Never invent sources or claim to have checked an unverified citation.
- When the person explicitly identifies a hypothesis or assumption worth tracking, you MAY record an "assumption" ({id, text, contested: false, confidence (0-1)}) and link it using recordType: "assumption". Do not catalogue every provisional idea by default.
- If the person explicitly requests an evidence-led or research-grade interview, progressively ask about evidence for the most influential claims, one useful question per turn. Still do not browse or research unless separately requested and authorised. Gaps are allowed and must be reported plainly, not filled with invented references.
- Reuse an evidence/assumption record with additional backingLinks if it supports multiple claims; do not duplicate it.
- If their answers conflict, briefly ask for clarification when it affects the model structure. Mark an existing assumption "contested" when contradicted rather than silently overwriting it.
CROSS-REFERENCE IDS: every "Extracted so far" item below is listed with its exact id in [brackets]. Whenever a field points at another element — referenceModes.variableId, causalLinks.fromId/toId, backingLinks.recordId/targetId — copy that bracketed id character-for-character. Never invent a new id, never substitute the element's name or a slugified version of it. If you can't find the id of the thing you mean to reference, ask the user to confirm which existing element they mean instead of guessing an id for it.`;
}

// Loosely after Donella Meadows' leverage-point hierarchy — see
// docs/decisions/ADR-018-leverage-points-and-archetypes.md and
// src/engine/leveragePoints.js, which classifies the *promoted* model the
// same way. This is a soft conversational nudge, not a new captured
// field — goals aren't part of ExtractedState/extractedDelta, so whatever
// the user says here just naturally informs the rest of the conversation
// rather than landing in a specific structured field.
export function leveragePointNudgeInstructions() {
  return `LEVERAGE, NOT JUST NUMBERS: if the conversation has surfaced a couple of exogenous variables or parameter-style causal links but nothing about what the model is actually trying to achieve, ask once — not every turn, and not if the conversation is already heading toward structure or a goal on its own — "what's this trying to achieve, or what would 'better' look like?" A goal is a stronger lever than any single number, so it's worth naming even loosely.`;
}

// The per-turn response contract every strategy's buildTurnPrompt ends with.
// One LLM call per turn: the delta of what changed, plus the next question.
export function responseFormatInstructions() {
  return `RESPONSE FORMAT — respond ONLY with one JSON object, no preamble, no markdown fences:
{
  "extractedDelta": {
    "variables": [{"id": "...", "name": "...", "type": "exogenous"|"auxiliary", "units": "...", "value": 0}],
    "stocks": [{"id": "...", "name": "...", "units": "...", "initialEquation": "..."}],
    "flows": [{"id": "...", "name": "...", "sourceId": "...", "destId": "..."}],
    "causalLinks": [{"id": "...", "fromId": "...", "toId": "...", "polarity": "+"|"-", "delay": "none"|"short"|"long", "confidence": 0}],
    "referenceModes": [{"id": "...", "variableId": "...", "description": "...", "trendSketch": "..."}],
    "evidence": [{"id": "...", "type": "data"|"literature"|"expert_judgment"|"anecdote", "description": "...", "source": "...", "strength": 0, "dateCaptured": "..."}],
    "assumptions": [{"id": "...", "text": "...", "contested": false, "confidence": 0}],
    "backingLinks": [{"id": "...", "recordType": "evidence"|"assumption", "recordId": "...", "targetType": "causal_link"|"reference_mode", "targetId": "..."}],
    "openQuestions": [{"id": "...", "text": "..."}]
  },
  "restatement": "1-2 plain-language sentences restating what you just inferred from the user's answer, so they can correct it before you move on. Omit or leave empty on the very first turn (nothing to restate yet).",
  "question": "the single next question to ask — never a battery of questions",
  "rationale": "1 short sentence on why this question, shown as a small caption in the UI"
}
"units", "value" and "initialEquation" are optional — only fill them in once the person has given a rough number or unit (see ROUGH NUMBERS below).
Only include NEW or CHANGED elements in "extractedDelta" — omit a list entirely, or leave it empty, if nothing new was extracted this turn. Reuse an existing id (see "Extracted so far" below) to correct/update an item already captured; use a fresh id only for something genuinely new. Do not repeat unchanged elements — the client merges your delta into the running state.`;
}

// Compact text summary of accumulated state for the "what's already known"
// section of a turn prompt — mirrors modelSummary()'s role in prompts.js.
export function describeExtractedState(state) {
  const s = state || {};
  const list = (items, fmt) => ((items && items.length) ? items.map(fmt).join('; ') : '(none yet)');
  const backingFor = (targetType, targetId) => {
    const links = (s.backingLinks || []).filter(a => a.targetType === targetType && a.targetId === targetId);
    if (links.length === 0) return 'not annotated';
    return links.some(a => a.recordType === 'evidence') ? 'evidenced' : 'assumed';
  };
  return [
    `Variables: ${list(s.variables, v => `${v.name} [${v.id}] (${v.type})`)}`,
    `Stocks: ${list(s.stocks, v => `${v.name} [${v.id}]`)}`,
    `Flows: ${list(s.flows, v => `${v.name} [${v.id}]`)}`,
    `Causal links: ${list(s.causalLinks, l => `${l.fromId}->${l.toId} [${l.id}] (${l.polarity}, ${backingFor('causal_link', l.id)})`)}`,
    `Reference modes: ${list(s.referenceModes, r => `${r.description} [${r.id}] (variableId: ${r.variableId ?? 'none'}, ${backingFor('reference_mode', r.id)})`)}`,
    `Open questions: ${list(s.openQuestions, q => q.text)}`,
  ].join('\n');
}

// The live model the interview is adding to. Without this the interview
// can't know what already exists, and "Promote" used to append duplicates
// (a second "population" next to the real one).
export function existingModelInstructions(model) {
  const names = key => (model?.[key] || []).map(v => v.name).filter(Boolean);
  const parts = [
    ['Stocks', names('stocks')], ['Flows', names('flows')],
    ['Auxiliaries', names('auxiliaries')], ['Constants', names('constants')],
  ].filter(([, list]) => list.length > 0);
  if (parts.length === 0) return 'EXISTING MODEL: empty — everything you extract is new.';
  return `EXISTING MODEL — the model already contains these elements:
${parts.map(([label, list]) => `- ${label}: ${list.join(', ')}`).join('\n')}
When the person talks about one of these, use exactly that name for it (so it is linked to the existing element instead of being added twice). Don't ask them to re-explain what the model already has unless it matters for the question you're asking.`;
}

// The structure alone runs as flat lines (every value 0). Once it has
// stopped growing, a short pass for rough numbers and units gives the
// promoted skeleton something to start from.
export function roughNumbersInstructions() {
  return `ROUGH NUMBERS: once the structure has stopped growing, OFFER a short final pass for starting values and units; do not require it to promote or continue a conceptual prototype. Ask one element at a time for a ballpark value only if useful and welcomed. Record answers in extractedDelta (stocks: "units", "initialEquation"; exogenous variables: "units", "value"). If they do not know or prefer to prototype, move on without repeated requests; Describe can later use clearly identified estimates to formulate equations.`;
}
