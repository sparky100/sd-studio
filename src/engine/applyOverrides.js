// Pure function — produces a modified model_json with parameter overrides applied.
// Used by sensitivity analysis (item 1) and scenario comparison (item 2) to build
// the N model variants passed into batchRun(). No React, no DOM, no Supabase.

import { hasSubscripts } from './subscriptUtils.js';

// overrides: { [variableId]: number } — only constants (value) and stock initial
// conditions (initialEquation, as a numeric literal) may be overridden. Unknown
// ids (e.g. a variable deleted since a scenario was saved) are ignored, and their
// ids are returned in `skipped` so callers can warn the user.

export function applyOverrides(modelJson, overrides = {}) {
  const entries = Object.entries(overrides || {});
  if (entries.length === 0) {
    return { model: modelJson, skipped: [] };
  }

  const constants = [...(modelJson.constants || [])];
  const stocks = [...(modelJson.stocks || [])];
  const skipped = [];

  for (const [id, value] of entries) {
    const cIdx = constants.findIndex(c => c.id === id);
    if (cIdx !== -1) {
      if (hasSubscripts(constants[cIdx])) { skipped.push(id); continue; } // subscripted (any dimension) — see listOverridableVariables
      constants[cIdx] = { ...constants[cIdx], value };
      continue;
    }
    const sIdx = stocks.findIndex(s => s.id === id);
    if (sIdx !== -1) {
      if (hasSubscripts(stocks[sIdx])) { skipped.push(id); continue; }
      stocks[sIdx] = { ...stocks[sIdx], initialEquation: String(value) };
      continue;
    }
    skipped.push(id);
  }

  return { model: { ...modelJson, constants, stocks }, skipped };
}

// Variables a sensitivity sweep or scenario override may target — constants and
// stock initial conditions only (flows/auxiliaries are derived, not parameters).
// Subscripted (array) variables are excluded, single- or multi-dimensional
// alike: applyOverrides() sets a single numeric value, which would silently
// clobber a subscripted constant's per-element value map. Sweeping/overriding
// individual (composite) elements isn't supported yet (see
// docs/decisions/ADR-004-subscripts.md and the Phase 3 plan).
export function listOverridableVariables(modelJson) {
  return [
    ...(modelJson.constants || []).filter(c => !hasSubscripts(c)).map(c => ({ id: c.id, name: c.name, kind: 'constant', value: Number(c.value ?? 0) })),
    ...(modelJson.stocks || []).filter(s => !hasSubscripts(s)).map(s => ({ id: s.id, name: s.name, kind: 'stock-initial', value: Number(s.initialEquation) || 0 })),
  ];
}
