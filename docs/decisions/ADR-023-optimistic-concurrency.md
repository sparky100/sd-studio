# ADR-023 — Optimistic Concurrency on `sd_models`

**Status:** Accepted
**Date:** August 2026

## Context

`docs/decisions/ADR-011-collaboration.md` shipped named-collaborator access
control (Phase A) but explicitly deferred a real, acknowledged correctness
gap in its Phase B section: two people (or two tabs) editing the same model
can both load it, each make changes, and the second Save **silently**
overwrites the first, with zero detection. `updateModel(id, updates)` was a
blind `.update().eq('id', id)` with no read-modify-write check, and neither
`ModelDetail.jsx`'s `handleSave` nor `handleNameBlur` even looked at the
`{ data, error }` result — a save could fail for any reason (this race
included) and the UI would proceed as if it had succeeded.

This ADR closes the *silent* half of that gap. It does **not** attempt live
simultaneous co-editing, presence, or CRDT/OT — ADR-011 already reserved that
for a separate, future ADR with its own trade-off analysis, and this ADR
doesn't change that boundary. The goal here is narrower and achievable in a
normal engineering pass: a stale save must fail loudly and recoverably,
never silently.

## Decision

**A `row_version` integer column on `sd_models`, bumped by a Postgres
trigger on every update**, mirroring the existing trigger pattern
(`sd_models_updated_at`, `sd_models_lock_check` from `007_sd_model_lock.sql`).
Every write sends the `row_version` it last read as an
`.eq('row_version', expected)` filter — a real compare-and-swap enforced by
Postgres, not a client-side comparison. A stale write matches zero rows and
fails instead of clobbering.

Named `row_version`, not `version` — `sd_model_versions` / `getModelVersions`
/ the "Versions" tab (ADR-006) already own the word "version" to mean
*user-saved checkpoint*. A same-named row-revision counter living in the
same conflict-resolution code as that feature would be a standing source of
confusion.

**Three distinct outcomes from a zero-rows-matched write, not two.**
PostgREST returns the same `PGRST116` code whether the `row_version` filter
missed (a real conflict) *or* the row simply isn't visible/writable under
RLS for this user (a permission denial) — and the two need different
handling. `updateModel` re-reads the row on `PGRST116` and compares versions
to disambiguate:
- re-read's `row_version` differs from what was expected → `SD_VERSION_CONFLICT`
  (a real stale write — someone else saved in between).
- re-read's `row_version` is unchanged → `SD_UPDATE_DENIED` (the filters
  matched fine; RLS rejected the write on permission grounds).
- re-read finds nothing → `SD_MODEL_UNAVAILABLE` (deleted, or access removed).

This comparison is load-bearing, not defensive: without it, a viewer-role
collaborator (or anyone viewing a public model) hitting Save would be told
"conflict," retry at the "fresh" version they just read, get zero rows
again, and loop forever — the real problem (no write permission) never
having a version that would ever succeed.

**`row_version` lives outside the in-memory `model` object client-side.**
`ModelDetail.jsx`'s `handleSave` (and `VersionHistoryPanel.jsx`'s own
similar destructure) does `const { id, name, description, is_public,
is_locked, ...model_json } = model` — an unlisted `row_version` field would
silently ride along inside `...model_json` and get baked into both the
persisted model content and every saved checkpoint. Kept as sibling
component state instead, set on load and after every successful write.

**Two tiers of conflict handling, matched to what's actually at stake:**

- **Full-model content saves** (`ModelDetail.jsx`'s primary Save button) show
  an explicit `SaveConflictDialog` — "keep mine" or "take theirs." Silently
  picking a winner here could discard real modeling work, so the user
  decides.
- **Narrow, single-field, absolute-value patches** — model name (name-blur
  save), tags, the lock flag, the public/private toggle, and the
  causal-links backfill run immediately after `duplicateModel`'s insert — go
  through a new `updateModelField(id, updates, expectedVersion)` helper that
  retries **once**, silently, against the freshly-read row. Reapplying the
  same absolute value on top of the current row is unambiguously correct for
  these; none of them can discard someone else's *content* edits the way a
  full model save could.

  **Named exception, not an oversight:** this means a concurrent *rename*
  can still be silently overwritten by this path — if two people rename the
  model within the same short window, the second `updateModelField` retry
  simply wins, the same way the old blind write always did. This is an
  accepted, scoped trade-off: a lost rename is trivially recoverable (rename
  it again), unlike lost equation edits.

**The conflict dialog auto-checkpoints whichever side is about to be
discarded, before either destructive choice executes**, reusing the
existing `sd_model_versions` table (ADR-006):
- "Keep mine" first saves the about-to-be-overwritten server copy as a
  version, labeled `Conflict backup — server copy at <time>`, then retries
  the save at the newly-read version.
- "Discard mine" first saves the user's own about-to-be-replaced in-memory
  model as a version, labeled `Conflict backup — your changes, replaced by
  the latest saved version`, then loads the server's copy.

**If the checkpoint insert itself fails, the destructive action is
aborted** — the dialog stays open with an error message, and neither side's
data is touched. Silently proceeding without the promised backup would be
strictly worse than the original silent-LWW bug, since the user was
explicitly told a backup would exist.

**The checkpoint-then-write sequence is not atomic, but is still safe if the
second half fails**, by construction: the follow-up write is itself a
compare-and-swap (`.eq('row_version', ...)`), so if a third write lands in
the gap between the checkpoint and the retry, that retry also matches zero
rows and nothing is overwritten. Worst case is an orphaned-but-harmless
backup row — never an unbacked overwrite. The dialog handles a second
`SD_VERSION_CONFLICT` on "keep mine" by re-opening against the newer copy,
rather than failing outright.

**A checkpoint written to protect one user's work must be visible to that
user, even if a different collaborator's action created it.** `sd_model_
versions`' existing "owner full access" policy (`002_sd_model_versions.sql`)
keys off the *version row's own* `user_id` (its author), and its
collaborator-read policy (`003_sd_model_collaborators.sql`) keys off
`sd_model_collaborators` — to which the model's *owner* never belongs. So a
checkpoint an editor collaborator creates to protect the owner's
about-to-be-overwritten work was, before this ADR, invisible to that owner —
the safety net silently failed in exactly the cross-user case it exists for.
This migration adds owner-scoped read + delete policies on
`sd_model_versions`, matching `003`'s existing "owner manages" shape on
`sd_model_collaborators`. No RLS recursion: the inner `sd_models` lookup
only re-enters `sd_is_collaborator`, already `SECURITY DEFINER` for
precisely this reason (see ADR-011's addendum). No owner-*update* policy —
relabelling another user's checkpoint isn't needed.

**Deploy ordering: the migration must land before the matching app
build.** `updateModel` tolerates a missing/undefined `expectedVersion`
(an unconditional write, also used for a build briefly running against a
pre-`008` database), but every write after this change sends one, so the
`row_version` column must already exist by the time that code ships.

## Schema

```sql
alter table sd_models add column if not exists row_version integer not null default 1;
-- before-update trigger sd_models_bump_row_version: new.row_version = old.row_version + 1

-- new: model owner can read/delete any version row on their own model,
-- not just ones they authored themselves
create policy "sd_model_versions: model owner read"   on sd_model_versions for select ...
create policy "sd_model_versions: model owner delete" on sd_model_versions for delete ...
```
See `supabase/migrations/008_sd_models_optimistic_concurrency.sql` for the
full, commented migration.

## Consequences

**Good:**
- The silent half of last-write-wins is closed for every write path that
  touches `sd_models`, not just the primary content save.
- Nobody's work is unrecoverably lost even when a conflict is explicitly
  resolved in the other direction — the checkpoint-first sequencing and its
  compare-and-swap safety property guarantee that.
- `handleSave`/`handleNameBlur` now actually look at their write results — a
  pre-existing, independent bug (any save failure was silently swallowed)
  is fixed as a byproduct, not just the concurrency gap.

**Trade-offs:**
- Live simultaneous co-editing/presence is unchanged and still out of
  scope — this ADR detects and resolves conflicts at save time, it does not
  prevent them from happening or show who else is currently editing.
- A concurrent rename can still be silently overwritten (see the named
  exception above) — a deliberate, scoped trade-off, not a gap in the
  design.
- If the discarded local edits and the newly-loaded remote model differ
  only in canvas node position, `VisualDesigner` won't visually resync until
  the next interaction (`pushChange` doesn't bump `historyHook.restoreToken`)
  — the same boundary ADR-006's own version-restore already ships with, not
  a new one introduced here.
- **RLS policy correctness (as opposed to the schema/trigger logic) still
  cannot be exercised by the Vitest suite** — it mocks the Supabase client
  entirely (`tests/ui/db.test.js`), the same standing limitation ADR-011's
  own Trade-offs section already names. The two new `sd_model_versions`
  policies, and the compare-and-swap behavior generally, need manual/staging
  verification against a real second authenticated session before this
  migration is applied to production — not just code review of the SQL.
- `ModelDetail.jsx`'s save flow itself (the conflict dialog's async
  sequencing) isn't exercised end-to-end by Vitest — matches this session's
  established coverage boundary for other `ModelDetail`-adjacent flows
  (e.g. `AIDesigner.jsx`/`InterviewDesigner.jsx`). `tests/ui/db.test.js` and
  `tests/ui/SaveConflictDialog.test.jsx` carry the actual logic under test.
