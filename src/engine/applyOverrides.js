// Pure function — produces a modified model_json with parameter overrides applied.
// Used by sensitivity analysis (item 1) and scenario comparison (item 2) to build
// the N model variants passed into batchRun(). No React, no DOM, no Supabase.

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
      if (constants[cIdx].subscript) { skipped.push(id); continue; } // subscripted — see listOverridableVariables
      constants[cIdx] = { ...constants[cIdx], value };
      continue;
    }
    const sIdx = stocks.findIndex(s => s.id === id);
    if (sIdx !== -1) {
      if (stocks[sIdx].subscript) { skipped.push(id); continue; }
      stocks[sIdx] = { ...stocks[sIdx], initialEquation: String(value) };
      continue;
    }
    skipped.push(id);
  }

  return { model: { ...modelJson, constants, stocks }, skipped };
}

// Variables a sensitivity sweep or scenario override may target — constants and
// stock initial conditions only (flows/auxiliaries are derived, not parameters).
// Subscripted (array) variables are excluded: applyOverrides() sets a single
// numeric value, which would silently clobber a subscripted constant's
// per-element value map. Sweeping/overriding individual array elements isn't
// supported yet (see docs/decisions/ADR-004-subscripts.md).
export function listOverridableVariables(modelJson) {
  return [
    ...(modelJson.constants || []).filter(c => !c.subscript).map(c => ({ id: c.id, name: c.name, kind: 'Constant', value: Number(c.value ?? 0), isBoolean: !!c.isBoolean })),
    ...(modelJson.stocks || []).filter(s => !s.subscript).map(s => ({ id: s.id, name: s.name, kind: 'Stock (initial)', value: Number(s.initialEquation) || 0 })),
  ];
}
