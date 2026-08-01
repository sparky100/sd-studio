# ADR-019: Remove the dead public-share route

**Status:** Accepted
**Date:** 2026-07-31

## Context

`src/ui/shared/SharedRunView.jsx` implemented an unauthenticated
`/shared/run/[runId]` route (wired in `src/ui/App.jsx`), gated on
`run.model_snapshot.is_public`. Auditing this during a security/
performance review found it was unreachable in practice:

- No UI anywhere ever sets a model's `is_public` flag to `true` — it's
  read and displayed (`ModelDetail.jsx`, `ModelLibrary.jsx`) but never
  written. The "Share" action in `ModelLibrary.jsx` opens
  `CollaboratorsPanel` (named viewer/editor invites), which is unrelated.
- No migration grants `anon` a `SELECT` policy on `sd_runs`. RLS only
  allows the owner and named collaborators (`supabase/migrations/
  001_sd_studio_tables.sql`, `003_sd_model_collaborators.sql`), so even if
  `is_public` were somehow set, an anonymous visitor to `/shared/run/*`
  would still be blocked by RLS and just see the route's own "not
  publicly shared" error.

So the route always renders an error for every visitor — dead code, not a
live feature. It fails safe today, but a naive future migration adding an
`is_public`-based anon `SELECT` policy without also auditing what
`model_snapshot` exposes (full equations, description, evidence records)
would turn it into a real feature with a security surface nobody had
designed for.

## Decision

Remove the route and `SharedRunView.jsx` rather than leave a half-wired
feature in place. Public run sharing can be reintroduced later as a
deliberate feature: a UI control to set `is_public`, a tightly-scoped
anon RLS policy, and an explicit decision about what a `model_snapshot`
exposes to anonymous visitors — not resurrected by accident.

## Consequences

- `src/ui/shared/SharedRunView.jsx` deleted; the `/shared/run/[runId]`
  route removed from `src/ui/App.jsx`.
- No user-facing regression — the route never rendered anything but an
  error message for any real visitor.
- If public sharing is wanted later, treat it as new feature work with
  its own RLS design, not a resurrection of this file.
