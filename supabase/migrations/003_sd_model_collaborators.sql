-- SD Studio: named-collaborator access control (Phase A only — no live
-- co-editing). See docs/decisions/ADR-011-collaboration.md.
--
-- IMPORTANT: this migration extends RLS on existing, already-populated
-- tables (sd_models, sd_runs, sd_scenarios, sd_model_versions). Verify the
-- policies below against a staging Supabase project before applying to
-- production — the Vitest suite mocks the Supabase client entirely and
-- cannot exercise RLS correctness (see ADR-011's Trade-offs section).

-- ─────────────────────────────────────────────────────────────────────────────
-- MODEL COLLABORATORS
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_model_collaborators (
  id             uuid primary key default gen_random_uuid(),
  model_id       uuid references sd_models(id) on delete cascade not null,
  invited_by     uuid references auth.users(id) on delete cascade not null,
  invited_email  text not null,
  role           text not null default 'viewer' check (role in ('viewer', 'editor')),
  created_at     timestamptz not null default now(),

  unique (model_id, invited_email)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Shared RLS helper — defined once, referenced from every policy below that
-- needs it, so the four extended tables can't drift out of sync with a
-- subtly different copy-pasted EXISTS subquery.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function sd_is_collaborator(p_model_id uuid, p_min_role text default 'viewer')
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from sd_model_collaborators c
    where c.model_id = p_model_id
      and c.invited_email = auth.jwt() ->> 'email'
      and (p_min_role = 'viewer' or c.role = 'editor')
  );
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY — sd_model_collaborators itself
-- Owner manages invites for their own models; a collaborator can see their
-- own invite rows (so the UI can list "shared with me").
-- ─────────────────────────────────────────────────────────────────────────────

alter table sd_model_collaborators enable row level security;

drop policy if exists "sd_model_collaborators: owner manages"      on sd_model_collaborators;
drop policy if exists "sd_model_collaborators: invitee reads own"  on sd_model_collaborators;

create policy "sd_model_collaborators: owner manages"
  on sd_model_collaborators for all
  using (exists (select 1 from sd_models m where m.id = model_id and m.user_id = auth.uid()));

create policy "sd_model_collaborators: invitee reads own"
  on sd_model_collaborators for select
  using (invited_email = auth.jwt() ->> 'email');

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY — extend existing tables with collaborator access
-- viewer: read-only on sd_models/sd_runs/sd_scenarios/sd_model_versions
-- editor: viewer + can update sd_models, insert sd_runs/sd_scenarios/sd_model_versions
-- Collaborators can never delete anything, and never manage collaborators
-- themselves — that stays owner-only via the existing "owner full access"
-- policies, which are untouched by this migration.
-- ─────────────────────────────────────────────────────────────────────────────

drop policy if exists "sd_models: collaborator read"          on sd_models;
drop policy if exists "sd_models: collaborator editor update" on sd_models;
drop policy if exists "sd_runs: collaborator read"             on sd_runs;
drop policy if exists "sd_runs: collaborator editor insert"    on sd_runs;
drop policy if exists "sd_scenarios: collaborator read"        on sd_scenarios;
drop policy if exists "sd_scenarios: collaborator editor write" on sd_scenarios;
drop policy if exists "sd_model_versions: collaborator read"   on sd_model_versions;
drop policy if exists "sd_model_versions: collaborator editor insert" on sd_model_versions;

create policy "sd_models: collaborator read"
  on sd_models for select
  using (sd_is_collaborator(id, 'viewer'));

create policy "sd_models: collaborator editor update"
  on sd_models for update
  using (sd_is_collaborator(id, 'editor'));

create policy "sd_runs: collaborator read"
  on sd_runs for select
  using (sd_is_collaborator(model_id, 'viewer'));

create policy "sd_runs: collaborator editor insert"
  on sd_runs for insert
  with check (sd_is_collaborator(model_id, 'editor'));

create policy "sd_scenarios: collaborator read"
  on sd_scenarios for select
  using (sd_is_collaborator(model_id, 'viewer'));

create policy "sd_scenarios: collaborator editor write"
  on sd_scenarios for insert
  with check (sd_is_collaborator(model_id, 'editor'));

create policy "sd_model_versions: collaborator read"
  on sd_model_versions for select
  using (sd_is_collaborator(model_id, 'viewer'));

create policy "sd_model_versions: collaborator editor insert"
  on sd_model_versions for insert
  with check (sd_is_collaborator(model_id, 'editor'));

-- ─────────────────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

create index if not exists sd_model_collaborators_model_id_idx on sd_model_collaborators(model_id);
create index if not exists sd_model_collaborators_email_idx    on sd_model_collaborators(invited_email);
