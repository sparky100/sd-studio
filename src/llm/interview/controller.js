// Strategy registry + rule-based auto-switch heuristic (v1). Never silently
// swaps the active strategy — surfaces a dismissible suggestion via
// suggestSwitch(); switching only actually happens on explicit user action
// in InterviewDesigner.jsx.

import * as referenceModeFirst from './strategies/referenceModeFirst.js';
import * as causalMapping from './strategies/causalMapping.js';
import * as structuralIceberg from './strategies/structuralIceberg.js';
import { STRATEGY_IDS } from './strategyInterface.js';

export const STRATEGIES = {
  [STRATEGY_IDS.REFERENCE_MODE_FIRST]: referenceModeFirst,
  [STRATEGY_IDS.CAUSAL_MAPPING]: causalMapping,
  [STRATEGY_IDS.STRUCTURAL_ICEBERG]: structuralIceberg,
};

export const STRATEGY_LIST = Object.values(STRATEGIES);

export function getStrategy(id) {
  return STRATEGIES[id] || STRATEGIES[STRATEGY_IDS.REFERENCE_MODE_FIRST];
}

// Consecutive zero-new-element turns before suggesting a switch — shorter
// than isConverged's CONVERGED_STREAK (3) so this fires as an earlier,
// softer signal, not simultaneously with actual convergence.
const STUCK_THRESHOLD = 2;

// v1 heuristic: rule-based, not an LLM judgment call — just offers the next
// strategy in registry order. No attempt to judge which alternative
// technique fits better from transcript content; that's a reasonable v2 if
// this proves too blunt in practice.
export function suggestSwitch(sessionState, activeStrategyId) {
  const recent = sessionState?.recentDeltaSizes || [];
  if (recent.length < STUCK_THRESHOLD) return null;
  const stuck = recent.slice(-STUCK_THRESHOLD).every(n => n === 0);
  if (!stuck) return null;
  const active = getStrategy(activeStrategyId);
  if (active.isConverged(sessionState)) return null; // stuck AND converged just means "done"
  return STRATEGY_LIST.find(s => s.id !== activeStrategyId) || null;
}
