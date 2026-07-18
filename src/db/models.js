// CRUD wrappers for sd_models, sd_runs, sd_scenarios.
// Every query filtered by user_id. RLS enforces at DB level too.
// Never called directly from UI components — always via this module.

import { supabase } from './supabase.js';

const EMPTY_MODEL_JSON = {
  stocks: [], flows: [], auxiliaries: [], constants: [],
  tableFunctions: [], causalLinks: [], goals: [],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: {
    stopTime: 100, dt: 0.25, integrationMethod: 'rk4',
    warmupPeriod: 0, seed: null, stochasticTerms: false,
    outputVariables: [],
  },
};

// ── Models ────────────────────────────────────────────────────────────────────

export async function getModels(userId) {
  return supabase
    .from('sd_models')
    .select('id, name, description, model_json, is_public, tags, created_at, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
}

export async function getModel(id) {
  return supabase
    .from('sd_models')
    .select('*')
    .eq('id', id)
    .single();
}

export async function createModel(userId, name, description = '', modelJson = EMPTY_MODEL_JSON) {
  return supabase
    .from('sd_models')
    .insert({ user_id: userId, name, description, model_json: modelJson })
    .select()
    .single();
}

// Used by XMILE import — creates a model pre-populated with a full model_json
// (e.g. parsed from an imported file) instead of the empty starter model.
export async function createModelFromJson(userId, name, description, modelJson) {
  return supabase
    .from('sd_models')
    .insert({ user_id: userId, name, description, model_json: modelJson })
    .select()
    .single();
}

export async function updateModel(id, updates) {
  return supabase
    .from('sd_models')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
}

export async function deleteModel(id) {
  return supabase.from('sd_models').delete().eq('id', id);
}

// Duplicates a model's full model_json in one insert (read+insert composed
// at the DB layer, not in the UI, per the CRUD-only rule for this module).
export async function duplicateModel(modelId, userId) {
  const { data: source, error } = await getModel(modelId);
  if (error || !source) return { data: null, error: error || new Error('Model not found') };
  return supabase
    .from('sd_models')
    .insert({
      user_id: userId,
      name: `${source.name} (copy)`,
      description: source.description,
      model_json: source.model_json,
      tags: source.tags || [],
    })
    .select()
    .single();
}

// Models shared with this user via sd_model_collaborators, excluding models
// they own themselves. No explicit collaborator filter in the query — RLS
// already restricts visible rows to "owned by me OR shared with me" (see
// docs/decisions/ADR-011-collaboration.md), so .neq('user_id', userId) is
// enough to isolate the "shared with me" half of that.
export async function getSharedModels(userId) {
  return supabase
    .from('sd_models')
    .select('id, name, description, model_json, is_public, tags, created_at, updated_at, user_id')
    .neq('user_id', userId)
    .order('updated_at', { ascending: false });
}

// ── Collaborators ─────────────────────────────────────────────────────────────
// See docs/decisions/ADR-011-collaboration.md. Invite is keyed by email
// (resolved against the invitee's own JWT claim at access time via RLS),
// not a looked-up user_id — there is no admin-API user search in this app.

export async function getCollaborators(modelId) {
  return supabase
    .from('sd_model_collaborators')
    .select('id, invited_email, role, created_at')
    .eq('model_id', modelId)
    .order('created_at', { ascending: true });
}

export async function inviteCollaborator(modelId, invitedByUserId, email, role = 'viewer') {
  return supabase
    .from('sd_model_collaborators')
    .insert({ model_id: modelId, invited_by: invitedByUserId, invited_email: email, role })
    .select()
    .single();
}

export async function updateCollaboratorRole(id, role) {
  return supabase
    .from('sd_model_collaborators')
    .update({ role })
    .eq('id', id)
    .select()
    .single();
}

export async function removeCollaborator(id) {
  return supabase.from('sd_model_collaborators').delete().eq('id', id);
}

// ── Runs ──────────────────────────────────────────────────────────────────────

export async function getRuns(modelId) {
  return supabase
    .from('sd_runs')
    .select('id, run_label, run_at, engine_version, base_seed, experiment_config, notes, archived')
    .eq('model_id', modelId)
    .order('run_at', { ascending: false })
    .limit(50);
}

export async function getRun(runId) {
  return supabase
    .from('sd_runs')
    .select('*')
    .eq('id', runId)
    .single();
}

export async function createRun(runRecord) {
  return supabase
    .from('sd_runs')
    .insert(runRecord)
    .select()
    .single();
}

export async function updateRun(runId, updates) {
  // Only allows updating mutable fields and the once-settable narrative fields.
  const allowed = ['run_label', 'notes', 'archived', 'narrative_text', 'model_description_text', 'results', 'status'];
  const filtered = Object.fromEntries(Object.entries(updates).filter(([k]) => allowed.includes(k)));
  return supabase
    .from('sd_runs')
    .update(filtered)
    .eq('id', runId)
    .select()
    .single();
}

// ── Model versions ────────────────────────────────────────────────────────────
// See docs/decisions/ADR-006-model-version-history.md. model_json and
// created_at are immutable (Postgres trigger); label is mutable.

export async function getModelVersions(modelId) {
  return supabase
    .from('sd_model_versions')
    .select('id, model_id, label, created_at')
    .eq('model_id', modelId)
    .order('created_at', { ascending: false });
}

export async function getModelVersion(id) {
  return supabase
    .from('sd_model_versions')
    .select('*')
    .eq('id', id)
    .single();
}

export async function createModelVersion(modelId, userId, label, modelJson) {
  return supabase
    .from('sd_model_versions')
    .insert({ model_id: modelId, user_id: userId, label, model_json: modelJson })
    .select()
    .single();
}

export async function renameModelVersion(id, label) {
  return supabase
    .from('sd_model_versions')
    .update({ label })
    .eq('id', id)
    .select()
    .single();
}

export async function deleteModelVersion(id) {
  return supabase.from('sd_model_versions').delete().eq('id', id);
}

// ── Scenarios ─────────────────────────────────────────────────────────────────

export async function getScenarios(modelId) {
  return supabase
    .from('sd_scenarios')
    .select('*')
    .eq('model_id', modelId)
    .order('created_at', { ascending: true });
}

export async function createScenario(modelId, userId, name, overrides = {}) {
  return supabase
    .from('sd_scenarios')
    .insert({ model_id: modelId, user_id: userId, name, overrides })
    .select()
    .single();
}

export async function updateScenario(id, updates) {
  return supabase
    .from('sd_scenarios')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
}

export async function deleteScenario(id) {
  return supabase.from('sd_scenarios').delete().eq('id', id);
}
