# ADR-006 — Persisted Model Version History

**Status:** Accepted
**Date:** July 2026

## Context

SD Studio has two things that look like version history but aren't:
session-scoped undo/redo (`useModelHistory.js`, max 50 states, resets on
reload) and run snapshots (`sd_runs.model_snapshot`, a by-product of
running, not a deliberate save point). Neither lets a user look back at
"the model as it was last Tuesday" or restore a known-good state after a
reload. Professional/consultancy use needs an explicit, persisted version
history independent of both.

## Decision

**New table, not a JSONB column on `sd_models`.** Mirrors the existing
normalized pattern (`sd_runs`, `sd_scenarios` are already separate tables
keyed by `model_id`) rather than growing an unbounded array inside the
already-hot `sd_models` row. A new migration file
(`supabase/migrations/002_sd_model_versions.sql`) — `001_...` is never
edited after the fact, matching the existing convention.

**Explicit "Save a version" action, not auto-snapshot.** Every model edit
does not create a version — that would be noisy and defeat the purpose of a
deliberate checkpoint. The user clicks "Save version" (separate from the
existing "Save" button, which persists the working model_json to
`sd_models` as today) to create a named checkpoint.

**Same immutability approach as `sd_runs`.** `model_json` and `created_at`
are immutable once written — enforced by a Postgres trigger, not just
application logic — for the same R2/R3 professional-readiness reasons
`sd_runs.model_snapshot` is immutable: a saved version must mean what it
said when it was saved. `label` is the one mutable field (renaming a saved
version after the fact is harmless and useful).

**Schema:**
```sql
sd_model_versions (
  id, model_id, user_id,
  model_json    jsonb not null,   -- immutable
  created_at    timestamptz,      -- immutable
  label         text              -- mutable
)
```
RLS mirrors `sd_models`' owner-scoped policy shape.

**Restoring a version** replaces the working model with that version's
`model_json` through the existing `historyHook.pushChange(...)` path in
`ModelDetail.jsx` — so a restore is itself undoable via the normal
Ctrl+Z session undo, and still requires an explicit "Save" to persist to
`sd_models` (restoring doesn't silently overwrite the saved model on its
own).

## Consequences

**Good:**
- A genuine audit trail independent of both session undo/redo (which
  vanishes on reload) and run snapshots (which are a side-effect of
  running, not a deliberate checkpoint).
- Immutable-by-trigger versions can't be silently altered after the fact,
  consistent with how `sd_runs` already treats provenance data.

**Trade-offs:**
- No diff-between-versions UI in this pass — versions are listed and can be
  restored wholesale, not compared field-by-field. A reasonable fast-follow
  if usage shows it's wanted.
- No automatic pruning — a model saved very frequently will accumulate
  versions indefinitely. Left unaddressed for now; the "explicit save"
  design keeps volume naturally low compared to auto-snapshotting.
