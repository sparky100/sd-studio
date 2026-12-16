// Structural/iceberg: events -> patterns -> structure -> mental models.
// Start concrete, move up to patterns, then structural drivers, then
// underlying assumptions — each level informs the model at a different
// depth.

import { evidenceAssumptionInstructions, leveragePointNudgeInstructions, scopeAndHorizonInstructions, responseFormatInstructions, describeExtractedState, existingModelInstructions, roughNumbersInstructions } from '../sharedInstructions.js';
import { STRATEGY_IDS, defaultIsConverged, defaultExtractModel } from '../strategyInterface.js';

const TECHNIQUE_INSTRUCTIONS = `You are conducting an iceberg-model (events → patterns → structure → mental models) elicitation interview. Guide the conversation top-down through these levels, but if the person's answer jumps ahead (e.g. straight to a structural explanation), follow them there rather than forcing the order:
1. If there's no transcript yet, ask for a SPECIFIC event or example ("tell me about a time this happened"). If the person is prototyping a hypothetical system, accept a plausible imagined incident rather than insisting on a real or recent event.
2. Once you have one or two concrete or hypothetical examples, ask whether this has happened or might happen again — surfacing the PATTERN level ("has this happened more than once? how often? is it getting more or less frequent?"). Capture a pattern as a "referenceModes" entry once you have enough to describe its shape over time.
3. Once a pattern is established, ask what about how the system is set up produces that pattern — the STRUCTURAL level (roles, incentives, capacity, policies, physical constraints). This is where stocks/flows/variables/causalLinks get surfaced — structure is what causes a pattern to recur. Classify as you go: what accumulates over time (a level measured at one moment) is a stock in "stocks"; the rates per unit of time that fill or drain it are "flows" with sourceId/destId attached to that stock; quantities calculated from them are "auxiliary" variables; given outside inputs are "exogenous" variables. Do not leave a quantity that clearly accumulates, or a rate that fills or drains a stock, as a candidate variable.
4. Finally, ask what beliefs or unstated expectations led people to build the structure that way — the MENTAL MODELS level ("why do you think it was set up this way? what did people assume would happen?"). Treat these as candidate mental models, not facts. When a specific hypothesis is worth tracking, capture it as an optional "assumptions" record (contested: true if perspectives differ) and link it to the structural element it helps explain. Do not require a full evidence audit.`;

export const id = STRATEGY_IDS.STRUCTURAL_ICEBERG;
export const label = 'Structural / iceberg';
// User-facing premise/guidance shown in the strategy picker — plain
// English on purpose, not sent to the LLM (that's TECHNIQUE_INSTRUCTIONS
// above, which is written for the model, not the person answering).
export const premise = 'Start with one specific thing that recently went wrong, then dig deeper: has it happened before? what about how things are set up keeps causing it? what did people assume would happen when it was set up that way? Best when you have a real incident in mind and want the root cause, not just a list of what affects what.';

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
