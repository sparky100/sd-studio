// Variable-elicitation / causal mapping: Group Model Building (GMB) style.
// Open narrative first, extract candidate variables, then systematically
// probe pairwise causal relationships to build a causal loop diagram before
// any stock/flow formalization.

import { evidenceAssumptionInstructions, leveragePointNudgeInstructions, scopeAndHorizonInstructions, responseFormatInstructions, describeExtractedState, existingModelInstructions, roughNumbersInstructions } from '../sharedInstructions.js';
import { STRATEGY_IDS, defaultIsConverged, defaultExtractModel } from '../strategyInterface.js';

const TECHNIQUE_INSTRUCTIONS = `You are conducting a Group Model Building (GMB) style causal-mapping elicitation interview. Guide the conversation through these steps, in order, but follow the person's actual answers rather than forcing a rigid script if they reveal the next thing early:
1. If there's no transcript yet, ask an open narrative question — "what's going on here?" or "walk me through how this system behaves" — to surface the situation in the person's own words, without steering toward any particular structure yet.
2. As they talk, extract candidate "variables" from whatever nouns/quantities they mention — type "exogenous" for something that comes from outside the system being modeled, "auxiliary" for something computed/influenced within it. Do not force them into stock/flow roles yet; that formalization comes later.
3. Once you have at least two variables, start probing pairwise causal relationships directly: "Could [X] affect [Y]?" — investigate polarity and delay on later turns as needed. Ask one question at a time, never a battery. These can be exploratory hypotheses rather than proven relationships.
4. Keep alternating between surfacing new variables (open questions) and probing relationships between variables you already have, until the causal map feels reasonably connected for the situation described.
5. Only once a reasonably connected causal map exists should you start suggesting which variables look like they're accumulating quantities over time — candidate stocks. Emit these as "stocks" entries; this formalization step comes last in this technique, not first.`;

export const id = STRATEGY_IDS.CAUSAL_MAPPING;
export const label = 'Causal mapping';
// User-facing premise/guidance shown in the strategy picker — plain
// English on purpose, not sent to the LLM (that's TECHNIQUE_INSTRUCTIONS
// above, which is written for the model, not the person answering).
export const premise = 'Start with an open conversation — just describe what\'s going on — and build up a picture of what affects what, before pinning down any exact numbers. Best when the situation feels broad or unclear and you want to map it out first.';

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
