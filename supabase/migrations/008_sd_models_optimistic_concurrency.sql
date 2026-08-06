-- SD Studio: optimistic concurrency on sd_models.
-- See docs/decisions/ADR-023-optimistic-concurrency.md. Closes the *silent*
-- half of the last-write-wins limitation ADR-011 accepted in its Phase B
-- section: a save built on a stale read now fails loudly instead of
-- clobbering. Live co-editing/presence/CRDT remains out of scope.
--
-- ADD COLUMN ... NOT NULL DEFAULT is a fast default on PG11+ (attmissingval,
-- no table rewrite) — safe on a populated live table.
--
-- APPLY THIS MIGRATION BEFORE DEPLOYING THE MATCHING APP BUILD — updateModel
-- tolerates a missing/undefined expectedVersion (unconditional write), but
-- the app build after this change always sends one, so the DB column must
-- already exist.

alter table sd_models add column if not exists row_version integer not null default 1;

-- Server-authoritative: the client never sends row_version on write, so
-- new.row_version arrives equal to old.row_version and this unconditionally
-- advances it. Fires alongside sd_models_lock_check and sd_models_updated_at
-- (same-timing triggers fire in name order) — ordering is immaterial, since
-- a raise in any of them aborts the whole statement, bump included.
-- search_path pinned per 004_security_hardening.sql's precedent (the two
-- pre-existing sd_models triggers still lack this — pre-existing debt, not
-- reintroduced here).
create or replace function sd_models_bump_row_version()
returns trigger language plpgsql set search_path = public as $$
begin
  new.row_version = old.row_version + 1;
  return new;
end;
$$;

drop trigger if exists sd_models_bump_row_version on sd_models;
create trigger sd_models_bump_row_version
  before update on sd_models
  for each row execute function sd_models_bump_row_version();

-- ─────────────────────────────────────────────────────────────────────────────
-- Make the conflict-resolution safety net actually reachable by the model
-- OWNER, not just whichever collaborator's edit created the checkpoint.
--
-- Conflict resolution auto-checkpoints the about-to-be-lost side into
-- sd_model_versions (ADR-006). But 002's "owner full access" policy keys off
-- the VERSION ROW's own user_id (the checkpoint's author), and 003's
-- collaborator-read policy keys off sd_model_collaborators — to which the
-- model's owner never belongs. So a checkpoint written by an editor
-- collaborator to protect the OWNER's about-to-be-overwritten work was
-- invisible to that owner: the safety net silently failed in exactly the
-- cross-user case it exists for. Grant the model owner read + delete on
-- every version row of their own model, same shape as 003's
-- "sd_model_collaborators: owner manages". No RLS recursion: the inner
-- sd_models lookup only re-enters sd_is_collaborator, which is already
-- SECURITY DEFINER for exactly this reason (see ADR-011's addendum).
-- No owner-UPDATE policy — relabelling another user's checkpoint isn't
-- needed; renameModelVersion on a collaborator's row simply no-ops for the
-- owner, which is acceptable.
-- ─────────────────────────────────────────────────────────────────────────────

drop policy if exists "sd_model_versions: model owner read"   on sd_model_versions;
drop policy if exists "sd_model_versions: model owner delete" on sd_model_versions;

create policy "sd_model_versions: model owner read"
  on sd_model_versions for select
  using (exists (select 1 from sd_models m where m.id = model_id and m.user_id = auth.uid()));

create policy "sd_model_versions: model owner delete"
  on sd_model_versions for delete
  using (exists (select 1 from sd_models m where m.id = model_id and m.user_id = auth.uid()));
