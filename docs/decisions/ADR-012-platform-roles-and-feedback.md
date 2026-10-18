# ADR-012: Platform roles (admin) and in-app feedback

**Status:** Accepted
**Date:** 2026-07-18

## Context

The top-bar redesign (bringing SD Studio's header layout in line with the
sibling DES Studio app) needed an "Admin" entry point and Feedback/About
buttons. SD Studio had no platform-role concept of its own — `sd_models.user_id`
references `auth.users` directly, and access control elsewhere in the app
(`sd_model_collaborators`, ADR-011) is model-level (owner/editor/viewer), not
platform-level.

The initial version of this ADR proposed a new `sd_`-prefixed migration
(`profiles`, `sd_is_platform_admin()`, `sd_feedback`, a signup trigger) mirroring
DES Studio's own `ADR-008-platform-roles-saas-llm-configuration.md`. Before
applying that migration, inspecting the live Supabase project (`Des-studio`,
ref `znkknldzdfajcrpabtmg`) showed **SD Studio does not have its own Supabase
project** — it shares one Postgres database with DES Studio and a third app
("lens"). That project already has:

- `public.profiles` — with a `role` column (`'user'` default, `'admin'`),
  populated for every `auth.users` row via an existing `on_auth_user_created`
  trigger, and RLS letting any authenticated user read all profiles.
- `public.is_platform_admin()` — a `SECURITY DEFINER` helper checking
  `profiles.role = 'admin'` for `auth.uid()`.
- `public.feedback` — a table already shared across apps via an `app_name`
  column (existing values: `des-studio`, `lens`), with RLS letting users
  insert their own rows and `is_platform_admin()` gate admin read/update.

Since `auth.users` is the same table for every app on this project, "platform
admin" is necessarily a project-wide concept, not a per-app one — there was
never a scenario where SD Studio could have its own separate `profiles` table
without producing two conflicting notions of the same user's role. The
originally-drafted migration (`006_platform_roles_and_feedback.sql`) was
**discarded before being applied** — creating a second `profiles` table would
have collided with the existing one, and a parallel `sd_feedback` table would
have fragmented feedback data away from the existing cross-app triage surface.

## Decision

1. **Reuse the shared `profiles.role` / `is_platform_admin()` / `feedback`
   objects as-is.** No new migration. SD Studio's `src/db/models.js` queries
   these tables directly (`getProfile`, `submitFeedback`, `getFeedback`,
   `updateFeedbackStatus`), same as it already does for its own `sd_`-prefixed
   tables — this is not a new access pattern, just a shared-vs-owned table.
2. **`feedback.app_name = 'sd-studio'`** partitions this app's rows from
   `des-studio`/`lens` rows, matching the pattern the shared table already
   uses. All of SD Studio's feedback reads/writes filter or set this column.
3. **Admin promotion is not self-service** — it was already project-wide
   policy (DES Studio's ADR-008: "Admin assignment must not be self-service
   from the browser"), and stays that way. There is no SD-Studio-specific
   admin-promotion path to add.
4. **Platform admin does not grant model-level access.** Being an admin
   (project-wide) does not grant edit rights over another user's private
   models — that remains governed entirely by `sd_model_collaborators`
   (ADR-011), unchanged by this decision.
5. **In-app feedback** is the first — and, for now, only — surface gated
   behind the admin role in SD Studio's own UI: users submit feedback
   (bug/feature/question/other + message, 10–2000 chars validated
   client-side, matching the shared table's existing check constraints), and
   only admins can read or triage it (`status`: new/reviewed) via the new
   `AdminPanel.jsx`, scoped to `app_name = 'sd-studio'` rows.

## What was explicitly not built

DES Studio's `AdminPanel.jsx` is a large console covering user management,
tiers/plans, and feedback moderation. SD Studio's admin surface is scoped to
the one thing with real, functional backing in this app: a feedback triage
list for SD Studio's own submissions. This mirrors DES Studio's own ADR-008
framing ("This ADR does not implement the admin UI. It only defines the
role/settings architecture that the future UI must follow.") — the reference
project drew the same line for the same reason.

No `pg_net`/edge-function notification trigger was added for SD Studio
feedback — that infrastructure (webhook endpoint, project secrets) already
exists project-wide from DES Studio's setup and is out of scope for this
app's own decisions to touch.

### Update, 2026-10: read-only Users and Usage

Admin now also has read-only **Users** and **Usage** tabs: who has signed up, when they were last active, and how much they use Loop and the sibling apps. They are backed by one admin-only function, `get_admin_app_usage()` (`supabase/migrations/010_admin_app_usage.sql`, gated by `is_platform_admin()`), and the shared `get_signup_counts()`. Flow's `get_admin_user_stats()` counts only Flow models and runs, so it can't show Loop usage. The line above still holds for management: promoting, suspending and plans stay in Flow's admin panel. The Users tab also says where sign-up notifications go and can send a test. The notifications themselves (trigger and `notify-new-signup` function) are project-wide infrastructure in des-studio.

## Consequences

- Because the admin role is project-wide, promoting a user to admin in this
  Supabase project makes them an admin for **every app** sharing it (DES
  Studio, SD Studio, Lens) — not an SD-Studio-specific grant. This is a
  direct consequence of the shared `auth.users`/`profiles` design already in
  place before SD Studio existed, not a new decision made here.
- SD Studio ships **zero new migrations** for this feature — everything
  needed already exists on the live project. `getFeedback()`/
  `updateFeedbackStatus()` rely entirely on the existing `is_platform_admin()`
  RLS gate; a non-admin calling them simply gets an empty result set, not an
  error.
- Any future SD-Studio-specific admin feature should keep using
  `is_platform_admin()` and filter its own tables by ownership as normal —
  there is no `sd_`-prefixed parallel role system to keep in sync.
