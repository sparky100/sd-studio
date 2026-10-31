// Pure helpers for proposals — a proposal is a saved scenario (value
// overrides plus a reason) with a status. No React, no DOM, no Supabase.
// See docs/decisions/ADR-046-scenario-proposals.md.
//
// A proposal's changes use exactly the override format a scenario already
// has ({ id | id::element: value }), so applying one is applyOverrides and
// comparing one with the baseline is the scenario comparison.

import { applyOverrides, listOverridableVariables } from './applyOverrides.js';

export const PROPOSAL_STATUSES = ['open', 'adopted', 'declined', 'withdrawn'];

export const PROPOSAL_STATUS_LABELS = {
  open: 'Open',
  adopted: 'Adopted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

/** True for a scenario row that is a proposal rather than an ordinary scenario. */
export function isProposal(scenario) {
  return !!scenario && scenario.proposal_status != null;
}

/**
 * What a proposal changes, one row per override: the current value, the
 * proposed one, and whether anything actually differs. An override whose
 * variable has since been deleted is returned with `missing: true` so the
 * review can say so instead of silently dropping it.
 *
 * Rows come back in the model's own order (constants, then stock initials),
 * with missing ones last.
 */
export function proposalChanges(model, overrides) {
  const wanted = overrides || {};
  const byId = new Map(listOverridableVariables(model).map(v => [v.id, v]));
  const rows = [];
  for (const v of byId.values()) {
    if (!Object.prototype.hasOwnProperty.call(wanted, v.id)) continue;
    const to = Number(wanted[v.id]);
    rows.push({
      key: v.id, baseId: v.baseId, name: v.name, kind: v.kind,
      from: v.value, to, changed: v.value !== to, missing: false,
    });
  }
  for (const key of Object.keys(wanted)) {
    if (byId.has(key)) continue;
    rows.push({ key, baseId: key, name: key, kind: null, from: null, to: Number(wanted[key]), changed: true, missing: true });
  }
  return rows;
}

/**
 * True when the model has been saved since the proposal was written, so its
 * "current" column may not be what the proposer saw. Informational: the
 * proposal's values are absolute, so it can still be adopted.
 */
export function isStaleProposal(proposal, currentRowVersion) {
  const base = proposal?.base_row_version;
  return Number.isInteger(base) && Number.isInteger(currentRowVersion) && base < currentRowVersion;
}

/**
 * The model with a proposal adopted: its values written into the model's own
 * constants and stock initials. `adoptable` lists what will change,
 * `skipped` the override keys that no longer match anything (they are left
 * out, and the review should have shown them as missing).
 */
export function adoptProposal(model, overrides) {
  const { model: adopted, skipped } = applyOverrides(model, overrides || {});
  const adoptable = proposalChanges(model, overrides).filter(c => !c.missing && c.changed);
  return { model: adopted, skipped, adoptable };
}

/** One line for a list: "3 changes" or "no changes". */
export function proposalSummary(model, overrides) {
  const live = proposalChanges(model, overrides).filter(c => !c.missing && c.changed).length;
  return live === 0 ? 'no changes' : `${live} change${live === 1 ? '' : 's'}`;
}
