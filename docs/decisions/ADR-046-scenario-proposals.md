# ADR-046 — Proposals: a Scenario with a Status

**Status:** Accepted
**Date:** October 2026
**Builds on:** ADR-045 (model comments), ADR-011 (collaborators), ADR-023 (optimistic concurrency), ADR-033 (scenario overrides)

## Context

A reader who disagrees with an assumption can comment on it (ADR-045), but cannot show the alternative running. The aim is that they change values, say why, and the owner sees the effect next to the baseline before accepting or declining. That is review, not co-editing; ADR-011's position on live co-editing is unchanged.

## Decision

### A proposal is a scenario row with a status

A scenario already holds value overrides (`{ id | id::element: value }`) and a description, and the comparison view already runs scenarios against the baseline. So a proposal is a scenario with `proposed_by`, `proposal_status` (`open`, `adopted`, `declined`, `withdrawn`), `decided_by`, `decided_at`, `decision_note`, `base_row_version` and `proposed_by_email` (migration 021). The description is the reason. No new table.

This covers changed constants and stock initial values. It does not cover changed equations or structure; those would need a linked copy of the model and are only worth building if reviewers ask for them.

### Results are recomputed, not stored

The engine is deterministic and runs in the browser, so the review runs both sides when it is opened. Stored results would go stale the moment the model changed.

### Who may do what

| Action | Who |
|---|---|
| Open a proposal | owner or any current collaborator, viewers included, as themselves, status open |
| Edit an open proposal | its author |
| Withdraw it | its author, while open |
| Adopt or decline | the model's owner only, through `decide_proposal()` |
| Delete | author while open or withdrawn; only the owner once decided |

A decided or withdrawn proposal is frozen. An ordinary scenario can never become a proposal, or the reverse. A guard trigger enforces this, and records `proposed_by_email` from the session so the proposer still reads sensibly if their account is later deleted.

### Adopting is two steps, in this order

1. Save the new values into the model with the ADR-023 compare-and-swap (and a checkpoint version first).
2. Record the decision with `decide_proposal()`.

If step 1 fails the proposal stays open and can be retried. If step 2 fails after step 1 the values are in the model and the proposal still reads open; adopting again is a no-op because the values are absolute. The reverse order could mark something adopted that never reached the model.

### Two gaps in existing scenario rules had to close

Migration 021 fixes both, since proposals cannot work without them:

- **The owner could not see other people's scenarios.** `sd_scenarios` was readable by its own `user_id` and by collaborators, but not by the model's owner, so a scenario written by an editor was invisible to the person who owned the model. The owner now reads every scenario on the model.
- **Any signed-in user could attach a scenario to any model.** 001's "owner full access" policy is `for all using (auth.uid() = user_id)` with no WITH CHECK, so the USING test also governed inserts: a stranger's scenario with their own `user_id` and someone else's `model_id` was accepted. With the owner now able to read every scenario that would show strangers' rows on the owner's model. The policy now also requires a real relation to the model: owner or editor for an ordinary scenario, any current collaborator for their own proposal.

## Consequences

**Good:** about a quarter of the machinery of a fork-and-diff design; comparison, overrides and descriptions are reused as they are; comments (ADR-045) can hang off a proposal through the `proposal` anchor type or the scenario anchor.

**Trade-offs:**
- Only value changes. A reviewer who wants to change an equation still has to describe it in a comment.
- Adoption writes absolute values, so a proposal written against an older model version can still be adopted; it is flagged "written against an earlier version" so the owner knows the baseline column may have moved.
- As in ADR-011, these rules cannot be exercised by the Vitest suite. `supabase/tests/model_comments_rls/` runs them in a local Postgres with Supabase's auth functions stubbed; a check against staging with real sessions is still needed before applying.
- Migration 021 changes a policy on an existing table, so it should be applied deliberately and checked, not run with 020 unseen.

## Build order

3. This ADR, migration 021, `src/engine/proposals.js`, `src/db/proposals.js`, "Propose a change" in the Scenarios tab and "Propose these values" after a slider preview.
4. The review screen: change table, both runs overlaid, goals and conclusion-flip verdict, adopt with checkpoint, decline with a reply.

## Addendum — the review screen (build step 4)

The owner's "Review" on an open proposal (`ProposalReview.jsx`) shows the reason, a table of each changed value (current, proposed, change), both runs made at that moment, the goals' answers before and after ("1 of 3 goals changes its answer"), the final values of the output variables, a button to open both runs side by side in the existing comparison, the comment thread for that proposal, and Adopt or Decline with an optional note.

- Parameters are shown exactly as stored, not through the metric formatter, which rounds 0.15 to 0.2.
- The verdict is the goals' answers and the outputs. The conclusion-flip test (`conclusionFlip.js`) asks something different — whether nudging unbacked constants flips the conclusion — so it is not used here.
- Adopting is `handleAdoptProposal` in `ModelDetail.jsx`: checkpoint the model as it is, save the adopted values with the ADR-023 compare-and-swap, show them in the editor, and only then record the decision. A version conflict opens no dialog and overwrites nothing; the owner reloads and adopts again. It is available to the owner of an unlocked model only.
