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


alter table sd_model_collaborators enable row level security;
create policy "c owner" on sd_model_collaborators for all using (exists (select 1 from sd_models m where m.id=model_id and m.user_id=auth.uid()));
create policy "c invitee" on sd_model_collaborators for select using (invited_email = auth.jwt() ->> 'email');
create policy "sd_models: collaborator read" on sd_models for select using (sd_is_collaborator(id,'viewer'));
