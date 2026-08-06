# ADR-011 — Collaboration: Named Access Control (Phase A Only)

**Status:** Accepted
**Date:** July 2026

## Context

SD Studio has no collaboration of any kind — every table is scoped
`user_id = auth.uid()`, single-owner only. The `/shared/run/:id` read-only
link route exists in the UI but nothing sets `model_snapshot.is_public`, so
it's a dead end today (a separate, already-known bug, not addressed by this
ADR). A real "share this model with a colleague" feature needs actual
access-control plumbing, not just a public-link toggle.

This ADR covers **only** named-collaborator access control. It explicitly
does **not** cover live simultaneous multi-cursor co-editing — see the
Phase B section below for why that's a deliberate non-decision, not an
oversight.

## Decision — Phase A (built now)

**Invite by email, resolved via the JWT claim, not a user lookup.**
Supabase has no client-safe way to search `auth.users` by email (that needs
the service-role admin API, which would mean a new Edge Function purely for
this). Instead, an invite row stores the invited email as plain text; RLS
policies compare it against `auth.jwt() ->> 'email'` — the authenticated
requester's own verified email claim. This means an invite works
immediately without needing to resolve an email to a `user_id` at
invite-time, and works correctly even if the invited person hasn't signed
up yet (the row simply grants access the moment they authenticate with a
matching email).

**Schema:**
```sql
sd_model_collaborators (
  id, model_id, invited_by, invited_email,
  role text check (role in ('viewer','editor')),
  created_at
)
```

**A single RLS helper function, not copy-pasted `EXISTS` subqueries.**
`sd_is_collaborator(model_id, min_role)` is defined once and referenced from
every policy that needs it (`sd_models`, `sd_runs`, `sd_scenarios`,
`sd_model_versions`) — reduces the chance of a subtly-different, buggy
subquery being pasted into one policy but not another.

**Role semantics:**
- **viewer** — can read the model, its run history, scenarios, and saved
  versions. Cannot run, edit, save, or create scenarios/versions.
- **editor** — everything a viewer can, plus can save the model, run it
  (creating `sd_runs` rows), and create scenarios/versions. Editors cannot
  manage collaborators or delete the model — that stays owner-only.

**Cascading access, not just `sd_models`.** A collaborator who can't see
run history or scenarios has a much less useful "share" feature than one
who can — so `sd_runs`, `sd_scenarios`, and `sd_model_versions` each get an
additional collaborator-scoped policy, gated through the same helper
function, rather than only gating the top-level model row.

**Deliberately not touched:** the existing `is_public` flag and
`/shared/run/:id` route are unrelated to named collaboration and are left
exactly as they are (including their existing bug) — fixing that is a
separate, already-tracked item, not folded into this change.

## Decision — Phase B (explicitly NOT built)

Live simultaneous multi-cursor co-editing (real-time presence, conflict
resolution) is **not attempted** in this pass. Reasons, stated plainly
rather than glossed over:
- No realtime infrastructure is wired up in this codebase today (Supabase
  Realtime is available at the platform level but nothing here uses it).
- No CRDT/OT library is in place, and introducing one is a genuinely large
  architectural addition, not an incremental one.
- RLS as designed here is read/write *permission*, not *conflict
  resolution* — two editors could both load a model, each make changes,
  and the second Save silently overwrites the first (a classic
  last-write-wins race). That's an accepted, explicit limitation of Phase
  A, not something this ADR claims to solve.

If live co-editing is wanted later, that's a new ADR with its own
trade-off analysis (CRDT library choice, presence UI, conflict-resolution
strategy) — this ADR does not foreclose it, but does not attempt it either.

## Consequences

**Good:**
- No new Edge Function/admin-API surface — invite-by-email works entirely
  through RLS and the requester's own JWT.
- One shared RLS helper function keeps the four extended tables'
  collaborator policies consistent instead of drifting.

**Trade-offs:**
- **RLS correctness cannot be exercised by the current Vitest suite** — it
  mocks the Supabase client entirely (see `tests/ui/db.test.js`). This is a
  security-critical surface; the actual policies need manual verification
  against a real (or staging) Supabase project before this migration is
  applied to production, not just code review of the SQL.
- Last-write-wins on concurrent edits (see Phase B) — acceptable for
  "share with a colleague who reviews when I'm not looking," not for
  simultaneous co-editing.
- An invite is keyed to an email address, not a stable `user_id` — if the
  invited person's email changes, the invite silently stops matching (an
  edge case, not handled specially).

## Addendum — applied to the live project, security-advisor follow-up

`002`/`003` were applied to the shared Supabase project
(`znkknldzdfajcrpabtmg`, "Des-studio"). Running Supabase's security advisor
afterward surfaced two real findings, fixed in `004_security_hardening.sql`
and `005_revoke_anon_execute.sql`:

1. **`sd_is_collaborator` was callable directly as a public REST RPC by both
   `anon` and `authenticated`.** Supabase auto-grants `EXECUTE` on new
   public-schema functions to `anon`/`authenticated` by default — a
   role-specific grant, not just the `PUBLIC` pseudo-role, so
   `REVOKE ... FROM PUBLIC` alone didn't remove it (confirmed by inspecting
   `pg_proc.proacl` directly). Fixed by explicitly revoking from `anon`.
   `authenticated` **intentionally** keeps `EXECUTE` — this is not a
   remaining gap. `sd_is_collaborator` must stay `SECURITY DEFINER` and
   `authenticated`-executable specifically to avoid RLS recursion: if it
   ran as `SECURITY INVOKER`, its internal query against
   `sd_model_collaborators` would be subject to *that* table's own RLS
   under the invoker's identity, whose "owner manages" policy in turn
   queries `sd_models` — which would re-trigger `sd_models`' own
   `sd_is_collaborator`-calling policy. `SECURITY DEFINER` avoids that
   cycle by construction. The advisor still lists the `authenticated` grant
   (it flags *any* `SECURITY DEFINER` RPC exposure for review) — that's
   expected and intentional, not unresolved.
2. **Mutable `search_path` on `sd_model_versions_immutable_check`** (new in
   `002`) **and `sd_runs_immutable_check`** (pre-existing, same gap, same
   fix) — both pinned to `search_path = public`.

RLS *policy* correctness (as opposed to these function-level grant issues)
still has not been exercised against real authenticated sessions with
different roles — that remains a manual/staging verification task, as
stated in the Trade-offs section above.

## Addendum — the silent half of last-write-wins is closed (ADR-023)

The Phase B trade-off above ("two editors could both load a model... and the
second Save silently overwrites the first") is no longer fully accurate as
written: `docs/decisions/ADR-023-optimistic-concurrency.md` adds optimistic
concurrency control to `sd_models`, so a stale save now fails with an
explicit, recoverable conflict instead of silently clobbering. Live
simultaneous co-editing/presence/CRDT remains exactly as out of scope as
this ADR always said — ADR-023 detects and resolves conflicts at save time,
it does not prevent them from happening or add any notion of who else is
currently editing.
