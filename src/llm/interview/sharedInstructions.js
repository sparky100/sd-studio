// Prompt fragments shared by every interview strategy — evidence/assumption
// capture and the per-turn response contract are explicitly "not strategy-
// specific" per the proposal, so they live here once rather than being
// duplicated (and drifting) across strategies/*.js.

// "Routine, not interrogation": every asserted causal link, polarity, or
// reference-mode trend gets a lightweight "how do you know?" follow-up,
// inline, every turn — never batched to the end of the interview.
export function evidenceAssumptionInstructions() {
  return `EVIDENCE & ASSUMPTION CAPTURE (do this inline, every turn — never batch it at the end):
Whenever the user asserts a causal link, a polarity, or a reference-mode trend, follow up lightly with "how do you know?" and route the answer:
- Cites data, a study, a report, or another concrete source → create an "evidence" record ({id, type: "data"|"literature"|"expert_judgment"|"anecdote", description, source, strength (0-1, your best estimate from how firmly they described it), dateCaptured: today's date if unstated}) and add its id to the affected element's "evidenceIds".
- "That's just how it works" / "I'd expect..." / no real backing → create an "assumption" record ({id, text, contested: false, confidence (0-1), affects: [the affected element's id]}) and add its id to the affected element's "assumptionIds".
- If the user's answer conflicts with something asserted earlier in this conversation, say so directly in your restatement or question (e.g. "earlier you said X implied Y — this seems to say the opposite, same context or different?"). If it contradicts an existing assumption specifically, flip that assumption's "contested" to true (reuse its id in extractedDelta.assumptions with contested: true) rather than silently overwriting it.
Never let an asserted causal link or reference-mode trend go unbacked — an element with neither evidenceIds nor assumptionIds is exactly the gap this interview exists to close.`;
}

// The per-turn response contract every strategy's buildTurnPrompt ends with.
// One LLM call per turn: the delta of what changed, plus the next question.
export function responseFormatInstructions() {
  return `RESPONSE FORMAT — respond ONLY with one JSON object, no preamble, no markdown fences:
{
  "extractedDelta": {
    "variables": [{"id": "...", "name": "...", "type": "exogenous"|"auxiliary"}],
    "stocks": [{"id": "...", "name": "..."}],
    "flows": [{"id": "...", "name": "...", "sourceId": "...", "destId": "..."}],
    "causalLinks": [{"id": "...", "fromId": "...", "toId": "...", "polarity": "+"|"-", "delay": "none"|"short"|"long", "confidence": 0, "evidenceIds": [], "assumptionIds": []}],
    "referenceModes": [{"id": "...", "variableId": "...", "description": "...", "trendSketch": "...", "evidenceIds": [], "assumptionIds": []}],
    "evidence": [{"id": "...", "type": "data"|"literature"|"expert_judgment"|"anecdote", "description": "...", "source": "...", "strength": 0, "dateCaptured": "..."}],
    "assumptions": [{"id": "...", "text": "...", "contested": false, "confidence": 0, "affects": []}],
    "openQuestions": [{"id": "...", "text": "..."}]
  },
  "restatement": "1-2 plain-language sentences restating what you just inferred from the user's answer, so they can correct it before you move on. Omit or leave empty on the very first turn (nothing to restate yet).",
  "question": "the single next question to ask — never a battery of questions",
  "rationale": "1 short sentence on why this question, shown as a small caption in the UI"
}
Only include NEW or CHANGED elements in "extractedDelta" — omit a list entirely, or leave it empty, if nothing new was extracted this turn. Reuse an existing id (see "Extracted so far" below) to correct/update an item already captured; use a fresh id only for something genuinely new. Do not repeat unchanged elements — the client merges your delta into the running state.`;
}

// Compact text summary of accumulated state for the "what's already known"
// section of a turn prompt — mirrors modelSummary()'s role in prompts.js.
export function describeExtractedState(state) {
  const s = state || {};
  const list = (items, fmt) => ((items && items.length) ? items.map(fmt).join('; ') : '(none yet)');
  const backing = l => (l.evidenceIds?.length ? 'evidenced' : l.assumptionIds?.length ? 'assumed' : 'UNBACKED');
  return [
    `Variables: ${list(s.variables, v => `${v.name} (${v.type})`)}`,
    `Stocks: ${list(s.stocks, v => v.name)}`,
    `Flows: ${list(s.flows, v => v.name)}`,
    `Causal links: ${list(s.causalLinks, l => `${l.fromId}->${l.toId} (${l.polarity}, ${backing(l)})`)}`,
    `Reference modes: ${list(s.referenceModes, r => r.description)}`,
    `Open questions: ${list(s.openQuestions, q => q.text)}`,
  ].join('\n');
}
