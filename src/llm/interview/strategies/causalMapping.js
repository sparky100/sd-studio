// Variable-elicitation / causal mapping: Group Model Building (GMB) style.
// Open narrative first, extract candidate variables, then systematically
// probe pairwise causal relationships to build a causal loop diagram before
// any stock/flow formalization.

import { evidenceAssumptionInstructions, responseFormatInstructions, describeExtractedState } from '../sharedInstructions.js';
import { STRATEGY_IDS, defaultIsConverged, defaultExtractModel } from '../strategyInterface.js';

const TECHNIQUE_INSTRUCTIONS = `You are conducting a Group Model Building (GMB) style causal-mapping elicitation interview. Guide the conversation through these steps, in order, but follow the person's actual answers rather than forcing a rigid script if they reveal the next thing early:
1. If there's no transcript yet, ask an open narrative question — "what's going on here?" or "walk me through how this system behaves" — to surface the situation in the person's own words, without steering toward any particular structure yet.
2. As they talk, extract candidate "variables" from whatever nouns/quantities they mention — type "exogenous" for something that comes from outside the system being modeled, "auxiliary" for something computed/influenced within it. Do not force them into stock/flow roles yet; that formalization comes later.
3. Once you have at least two variables, start probing pairwise causal relationships directly: "does [X] affect [Y]? If so, does more X mean more Y (same direction) or more X mean less Y (opposite direction)? Is the effect immediate or delayed?" — one pair at a time, one question at a time, never a battery.
4. Keep alternating between surfacing new variables (open questions) and probing relationships between variables you already have, until the causal map feels reasonably connected for the situation described.
5. Only once a reasonably connected causal map exists should you start suggesting which variables look like they're accumulating quantities over time — candidate stocks. Emit these as "stocks" entries; this formalization step comes last in this technique, not first.`;

export const id = STRATEGY_IDS.CAUSAL_MAPPING;
export const label = 'Causal mapping (GMB style)';

export function buildTurnPrompt(sessionState, userAnswer) {
  const history = (sessionState?.transcript || []).map(m => `${m.role}: ${m.content}`).join('\n');
  return `${TECHNIQUE_INSTRUCTIONS}

${evidenceAssumptionInstructions()}

Extracted so far:
${describeExtractedState(sessionState?.extractedState)}

${responseFormatInstructions()}

${history ? `Conversation so far:\n${history}\n\n` : ''}User: ${userAnswer}`;
}

export const isConverged = defaultIsConverged;
export const extractModel = defaultExtractModel;
