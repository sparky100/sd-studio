import { supabase } from './supabase.js';

// Proposals: a proposal is a scenario (src/db/models.js) with a status, so
// reading them is getScenarios() and the columns arrive with it. This module
// holds the three writes that are not ordinary scenario edits.
// See docs/decisions/ADR-046-scenario-proposals.md and migration 021.
//
// What is allowed is decided by row security, a guard trigger and
// decide_proposal() in the database: any collaborator may open a proposal,
// only its author may withdraw it, and only the model's owner may decide it.

const COLUMNS = '*';
export const MAX_NOTE_LENGTH = 2000;

/**
 * Opens a proposal on a model. `reason` is required: a proposal without why
 * is a bare diff, and the reason is what the owner reads first.
 * `baseRowVersion` is the model version the author was looking at.
 */
export async function createProposal(modelId, userId, { name, overrides, reason, baseRowVersion = null }) {
  const title = typeof name === 'string' ? name.trim() : '';
  const why = typeof reason === 'string' ? reason.trim() : '';
  if (!title) return { data: null, error: new Error('Give the proposal a name.') };
  if (!why) return { data: null, error: new Error('Say why you are proposing this change.') };
  if (!overrides || Object.keys(overrides).length === 0) return { data: null, error: new Error('Choose at least one value to change.') };
  return supabase
    .from('sd_scenarios')
    .insert({
      model_id: modelId, user_id: userId, name: title, overrides, description: why,
      proposed_by: userId, proposal_status: 'open',
      base_row_version: Number.isInteger(baseRowVersion) ? baseRowVersion : null,
    })
    .select(COLUMNS)
    .single();
}

/** The author takes an open proposal back. */
export async function withdrawProposal(id) {
  return supabase.from('sd_scenarios').update({ proposal_status: 'withdrawn' }).eq('id', id).select(COLUMNS).single();
}

/**
 * The owner's decision, 'adopted' or 'declined', with an optional note.
 * Adopting does NOT change the model: the caller saves the new values first
 * (a compare-and-swap, ADR-023) and records the decision after, so a failed
 * save leaves the proposal open to try again.
 */
export async function decideProposal(id, status, note = '') {
  if (status !== 'adopted' && status !== 'declined') return { data: null, error: new Error(`A decision is adopted or declined, not ${status}.`) };
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > MAX_NOTE_LENGTH) return { data: null, error: new Error(`A note can be at most ${MAX_NOTE_LENGTH} characters.`) };
  return supabase.rpc('decide_proposal', { p_id: id, p_status: status, p_note: text || null });
}
