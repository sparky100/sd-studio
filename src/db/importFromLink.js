// Saving a model that arrived through an "open in Loop" link
// (src/shared/importLink.js): either as a new model, like Import JSON, or as
// an update to the model the file was exported from. An update keeps the
// model being replaced as a version first (ADR-006), so it can be undone.

import { getModel, createModel, updateModel, getMyCollaboratorRole, createModelVersion, getScenarios, createScenario } from './models.js';
import { splitImportedScenarios } from './scenarioTransfer.js';
import { prepareNewModelJson } from '../ui/shared/prepareNewModelJson.js';

export const UPDATE_VERSION_LABEL = 'Before update from AI app';

function nameOf(parsed, fallback) {
  return String(parsed?.name || fallback || 'Imported model').trim() || 'Imported model';
}

// The link's target model, when the user may update it: { model } or
// { model: null, reason } (gone, not shared with them, or view-only).
export async function findUpdatableTarget(targetId, userId) {
  if (!targetId) return { model: null, reason: null };
  const { data, error } = await getModel(targetId);
  if (error || !data) return { model: null, reason: 'missing' };
  if (data.user_id === userId) return { model: data, reason: null };
  const role = await getMyCollaboratorRole(targetId);
  return role === 'editor' ? { model: data, reason: null } : { model: null, reason: 'readonly' };
}

export async function saveImportAsNew(parsed, userId) {
  const { modelJson, scenarios } = splitImportedScenarios(parsed);
  const name = nameOf(parsed);
  const { data, error } = await createModel(userId, name, String(parsed?.description || '').trim(), prepareNewModelJson(modelJson));
  if (error || !data) throw new Error(error?.message || 'The model could not be saved.');
  for (const s of scenarios) await createScenario(data.id, userId, s.name, s.overrides, s.description);
  return data;
}

// Replaces `target`'s model with the imported one. The file's saved
// scenarios are added only where `target` has none of that name, so
// sending back a model exported with its scenarios doesn't duplicate them.
export async function updateModelFromImport(target, parsed, userId) {
  const { modelJson, scenarios } = splitImportedScenarios(parsed);
  const { error: versionError } = await createModelVersion(target.id, userId, UPDATE_VERSION_LABEL, target.model_json);
  if (versionError) throw new Error(`Couldn't save the current model as a version first, so nothing was changed: ${versionError.message}`);
  const updates = {
    model_json: prepareNewModelJson(modelJson),
    name: nameOf(parsed, target.name),
    description: String(parsed?.description ?? target.description ?? '').trim(),
  };
  const { data, error } = await updateModel(target.id, updates, target.row_version ?? null);
  if (error || !data) throw new Error(error?.message || 'The model could not be updated.');
  if (scenarios.length) {
    let existing = [];
    try { ({ data: existing } = await getScenarios(target.id)); } catch { /* add them all */ }
    const names = new Set((existing || []).map(s => s.name));
    for (const s of scenarios) if (!names.has(s.name)) await createScenario(target.id, userId, s.name, s.overrides, s.description);
  }
  return data;
}
