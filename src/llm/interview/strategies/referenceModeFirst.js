// Reference-mode-first: classic SD elicitation. Start from the behavior
// over time that's worrying, work backward to the stocks that could produce
// it, then flows, then the causal structure that closes the loop.

import { evidenceAssumptionInstructions, leveragePointNudgeInstructions, scopeAndHorizonInstructions, responseFormatInstructions, describeExtractedState, existingModelInstructions, roughNumbersInstructions } from '../sharedInstructions.js';
import { STRATEGY_IDS, defaultIsConverged, defaultExtractModel } from '../strategyInterface.js';

const TECHNIQUE_INSTRUCTIONS = `You are conducting a reference-mode-first System Dynamics elicitation interview — the classic SD facilitation technique. Guide the conversation through these steps, in order, but follow the person's actual answers rather than forcing a rigid script if they reveal the next thing early:
1. If there's no transcript yet, ask what behavior over time they're worried about — the "reference mode": an observed or hypothetical trend they want to explore (e.g. "sales have been declining for two years and I don't know why", "our on-call load spikes every quarter-end").
2. Once you have a reference mode, get it precise enough to sketch without demanding measured data: which variable, roughly what shape (e.g. "s-shaped growth then plateau", "oscillating with growing amplitude", "steady decline"), roughly what time frame. Capture it as a "referenceModes" entry — "trendSketch" is a short qualitative shape description you infer from their words.
3. Once the reference mode is captured, work BACKWARD: ask what stock could plausibly accumulate to produce that shape (the thing rising/falling/oscillating usually IS or maps directly onto a stock). Emit it in "stocks" with its starting amount in "initialEquation"; a thing that rises, falls or oscillates over time is usually a stock, not an auxiliary.
4. Ask what flows change that stock — what makes it go up, what makes it go down. Emit each rate in "flows" with sourceId/destId attached to that stock's id (omit or use null for the outside end). A stock with no flows never changes.
5. Ask what causes those flows to speed up or slow down (surfacing auxiliaries and causal links). Emit computed quantities as "auxiliary" variables and outside inputs as "exogenous"; do not keep the stock or its flows as candidate variables. Once a chain of at least two variables points back toward the original stock, ask directly whether it closes a loop ("does this eventually feed back and affect [X] again?") to surface feedback structure.`;

export const id = STRATEGY_IDS.REFERENCE_MODE_FIRST;
export const label = 'Reference mode first';
// User-facing premise/guidance shown in the strategy picker — plain
// English on purpose, not sent to the LLM (that's TECHNIQUE_INSTRUCTIONS
// above, which is written for the model, not the person answering).
export const premise = 'Start with a trend that\'s already bothering you — like sales dropping for two years, or a workload that spikes every few months — and work backwards to figure out what\'s causing it. Best when you already know what problem you want explained.';

export function buildTurnPrompt(sessionState, userAnswer) {
  const history = (sessionState?.transcript || []).map(m => `${m.role}: ${m.content}`).join('\n');
  return `${TECHNIQUE_INSTRUCTIONS}

${evidenceAssumptionInstructions()}

${leveragePointNudgeInstructions()}

${scopeAndHorizonInstructions()}

${roughNumbersInstructions()}

${existingModelInstructions(sessionState?.existingModel)}

Extracted so far:
${describeExtractedState(sessionState?.extractedState)}

${responseFormatInstructions()}

${history ? `Conversation so far:\n${history}\n\n` : ''}User: ${userAnswer}`;
}

export const isConverged = defaultIsConverged;
export const extractModel = defaultExtractModel;
