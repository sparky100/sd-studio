// Saved scenarios travel with a model's Export JSON file. They live in their
// own table (sd_scenarios), not in model_json, so Export JSON adds them as a
// top-level `scenarios` list and Import JSON splits that list back out and
// recreates the rows — it must never reach model_json. Overrides are keyed
// by variable id (applyOverrides.js), and an imported model keeps its ids,
// so they stay valid. Pure; the Supabase calls stay in the UI that uses it.

import { FORMAT_FIELD } from '../engine/modelFormat.js';

export const SOURCE_MODEL_FIELD = 'sourceModelId';

const cleanOverrides = overrides => Object.fromEntries(
  Object.entries(overrides && typeof overrides === 'object' && !Array.isArray(overrides) ? overrides : {})
    .filter(([k, v]) => typeof k === 'string' && k && typeof v === 'number' && Number.isFinite(v)),
);

// sd_scenarios rows → the file's `scenarios` list (no ids, owners or dates).
export function scenariosForExport(rows) {
  return (rows || [])
    .map(r => ({ name: String(r?.name || '').trim(), description: r?.description || '', overrides: cleanOverrides(r?.overrides) }))
    .filter(s => s.name && Object.keys(s.overrides).length > 0);
}

// An imported file → the model_json to create, plus the scenarios to create
// with it. Same rule as the Scenarios panel: a scenario needs a name and at
// least one numeric override; anything else is dropped.
export function splitImportedScenarios(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { modelJson: parsed, scenarios: [] };
  }
  // `loopFormat` (modelFormat.js) is file-level too: the format version the
  // file was written with. It describes the file, not the model, so it is
  // never stored in model_json.
  // `sourceModelId` is file-level as well: the model Export JSON wrote the
  // file from, so "open in Loop" can offer to update it (importLink.js).
  const { [FORMAT_FIELD]: _format, [SOURCE_MODEL_FIELD]: _source, ...rest } = parsed;
  if (!('scenarios' in rest)) return { modelJson: rest, scenarios: [] };
  const { scenarios, ...modelJson } = rest;
  return { modelJson, scenarios: Array.isArray(scenarios) ? scenariosForExport(scenarios) : [] };
}
