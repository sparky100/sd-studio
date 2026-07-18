-- SD Studio: persisted model version history.
-- See docs/decisions/ADR-006-model-version-history.md.
-- Never edit 001_sd_studio_tables.sql after the fact — new tables go in a
-- new migration file, matching the existing convention.

-- ─────────────────────────────────────────────────────────────────────────────
-- MODEL VERSIONS
-- model_json and created_at are immutable once written (trigger-enforced,
-- same approach as sd_runs.model_snapshot) — a saved version must mean what
-- it said when it was saved. label is the one mutable field.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_model_versions (
  id          uuid primary key default gen_random_uuid(),
  model_id    uuid references sd_models(id) on delete cascade not null,
  user_id     uuid references auth.users(id) on delete cascade not null,

  -- IMMUTABLE FIELDS — protected by trigger
  model_json  jsonb not null,
  created_at  timestamptz not null default now(),

  -- MUTABLE FIELDS
  label       text not null default ''
);

create or replace function sd_model_versions_immutable_check()
returns trigger language plpgsql as $$
begin
  if (old.model_json is distinct from new.model_json or
      old.created_at is distinct from new.created_at) then
    raise exception 'sd_model_versions: immutable fields cannot be modified after insert';
  end if;
  return new;
end;
$$;

drop trigger if exists sd_model_versions_immutability on sd_model_versions;
create trigger sd_model_versions_immutability
  before update on sd_model_versions
  for each row execute function sd_model_versions_immutable_check();

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────────────────────────────────────────

alter table sd_model_versions enable row level security;

drop policy if exists "sd_model_versions: owner full access" on sd_model_versions;

create policy "sd_model_versions: owner full access"
  on sd_model_versions for all using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

create index if not exists sd_model_versions_model_id_idx  on sd_model_versions(model_id);
create index if not exists sd_model_versions_user_id_idx   on sd_model_versions(user_id);
create index if not exists sd_model_versions_created_at_idx on sd_model_versions(created_at desc);
