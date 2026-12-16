// Running one saved scenario on the Run tab, instead of the base model.
//
// The Scenarios tab compares the base model with any number of scenarios.
// The Run tab runs one model at a time; these helpers let that one model be
// a scenario: the base model with the scenario's overrides applied, so every
// surface that reads the Run tab's result (Dominance, AI Insights, Tests, the
// diagram replay, the run report) sees the scenario.

import { applyOverrides } from '../../engine/applyOverrides.js';
import { isProposal } from '../../engine/proposals.js';

// Saved scenarios that can be run. A proposal (ADR-046) is a suggestion
// waiting for the owner's review, not one of the model's scenarios, so it is
// left out; it is still compared and reviewed from the Scenarios tab.
export function runnableScenarios(rows) {
  return (rows || []).filter(s => s && s.id != null && !isProposal(s));
}

// The model a run starts from: the base model, or the base model with the
// chosen scenario's overrides. A scenario with no overrides is the base model.
export function scenarioModel(model, scenario) {
  if (!scenario || !scenario.overrides || Object.keys(scenario.overrides).length === 0) return model;
  return applyOverrides(model, scenario.overrides).model;
}

// The overrides to store when a slider preview of a scenario is saved as a new
// scenario. The sliders only cover parameters that have a slider, so the
// scenario's own overrides are kept underneath them; otherwise a value the
// scenario set without a slider would be lost from the saved copy.
export function combinedOverrides(scenario, sliderOverrides) {
  return { ...(scenario?.overrides || {}), ...(sliderOverrides || {}) };
}

// The run's name in Run History: "Model · Scenario".
export function scenarioRunName(modelName, scenario) {
  const base = modelName || 'Model';
  return scenario ? `${base} · ${scenario.name}` : base;
}
