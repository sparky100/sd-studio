# ADR-012: Platform roles (admin) and in-app feedback

**Status:** Accepted
**Date:** 2026-07-18

## Context

The top-bar redesign (bringing SD Studio's header layout in line with the
sibling DES Studio app) needed an "Admin" entry point and Feedback/About
buttons. SD Studio had no platform-role concept at all — `sd_models.user_id`
references `auth.users` directly, with no `profiles` table, and access
control everywhere else in the app (`sd_model_collaborators`, ADR-011) is
model-level (owner/editor/viewer), not platform-level.

DES Studio already solved this exact problem — see its
`ADR-008-platform-roles-saas-llm-configuration.md`. Rather than design a new
scheme, this ADR adopts the same shape for SD Studio, scaled down to what
this app actually needs.

## Decision

1. **`profiles.role`** is the sole source of platform role: `'user'`
   (default) or `'admin'`, constrained by a CHECK. It is deliberately
   separate from model-level access (`sd_model_collaborators`) — being a
   platform admin does not grant edit rights over other users' private
   models. That would require a separate, explicit decision.
2. **Admin promotion is not self-service.** There is no UI path from an
   authenticated session to grant itself (or anyone else) the admin role.
   Promotion happens only via a trusted path — the Supabase SQL editor or a
   migration — matching DES Studio's ADR-008 exactly on this point.
3. **`sd_is_platform_admin()`** is a `SECURITY DEFINER` helper (same pattern
   as `sd_is_collaborator` in ADR-011) so any future RLS policy that needs to
   branch on admin status can do so without recursive-policy risk.
4. **A `sd_on_auth_user_created` trigger** inserts a `profiles` row for every
   new signup; the migration backfills one for every existing user.
5. **In-app feedback** (`sd_feedback` table) is the first — and, for now,
   only — thing gated behind the admin role: users can insert their own
   feedback (bug/feature/question/other + message, 10–2000 chars), and only
   admins can read or triage it (`status`: new/reviewed). This mirrors DES
   Studio's `feedback` table and RLS shape, minus its `pg_net`/edge-function
   notification trigger — that's an operational dependency (external webhook
   endpoint, Supabase project settings) out of scope for this pass and not
   something to add speculatively.

## What was explicitly not built

DES Studio's `AdminPanel.jsx` is a ~1000-line console covering user
management, tiers/plans, and feedback moderation — none of which SD Studio
has a data model for yet (no plans/tiers, no per-user suspension). Building
that here would be fabricating functionality with nothing behind it. SD
Studio's Admin panel is scoped to the one thing that has real, functional
backing: a feedback triage list. DES Studio's own ADR-008 draws this same
line ("This ADR does not implement the admin UI. It only defines the
role/settings architecture that the future UI must follow.") — so keeping
the admin surface minimal here is consistent with how the reference app
sequenced the same work, not a shortcut.

## Consequences

- Bootstrapping the *first* admin account requires a manual SQL statement
  against the live database (`update profiles set role = 'admin' where id =
  '<uuid>'`) — there is no seed data and no bootstrap flow, by design (see
  decision #2).
- Any future admin-gated feature must add its own explicit RLS policy using
  `sd_is_platform_admin()`; admin status is not a blanket bypass.
