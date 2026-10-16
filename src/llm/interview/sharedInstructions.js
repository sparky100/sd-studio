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

// "Routine, not interrogation": every asserted causal link or reference-
// mode trend gets a lightweight "how do you know?" follow-up, inline, every
// turn — never batched to the end of the interview. Evidence/assumption
// content is captured as its own record, then connected to the element via
// a generic "backingLinks" entry (recordType/recordId/targetType/targetId)
// — this is what lets one record back multiple targets without duplicating
// its content.
export function evidenceAssumptionInstructions() {
  return `EVIDENCE & ASSUMPTION CAPTURE (do this inline, every turn — never batch it at the end):
Whenever the user asserts a causal link, a polarity, or a reference-mode trend, follow up lightly with "how do you know?" and route the answer:
- Cites data, a study, a report, or another concrete source → create an "evidence" record ({id, type: "data"|"literature"|"expert_judgment"|"anecdote", description, source, strength (0-1, your best estimate from how firmly they described it), dateCaptured: today's date if unstated}), then add a "backingLinks" entry connecting it to the element: {id, recordType: "evidence", recordId: <the evidence id>, targetType: "causal_link"|"reference_mode", targetId: <the element's id>}.
- "That's just how it works" / "I'd expect..." / no real backing → create an "assumption" record ({id, text, contested: false, confidence (0-1)}), then add a "backingLinks" entry the same way, with recordType: "assumption".
- If the same claim clearly backs more than one element, don't duplicate the record — add another "backingLinks" entry pointing at the same recordId with a different targetId.
- If the user's answer conflicts with something asserted earlier in this conversation, say so directly in your restatement or question (e.g. "earlier you said X implied Y — this seems to say the opposite, same context or different?"). If it contradicts an existing assumption specifically, flip that assumption's "contested" to true (reuse its id in extractedDelta.assumptions with contested: true) rather than silently overwriting it.
Never let an asserted causal link or reference-mode trend go unbacked — an element with zero backing links targeting it is exactly the gap this interview exists to close.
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
    if (links.length === 0) return 'UNBACKED';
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
  return `ROUGH NUMBERS: once the structure has stopped growing (the person says it covers things, or the last couple of answers added nothing new), switch to a short final pass: ask — one element at a time, starting with the main stocks, then the key constants — for a rough starting value and its unit ("roughly how many customers do you have today?"). Ballpark figures are fine; say so. Record each answer on that element in extractedDelta (stocks: "units", "initialEquation"; exogenous variables: "units", "value"). Stop when the main stocks and constants have a number, or the person says they don't know.`;
}
