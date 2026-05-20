-- SD Studio tables
-- Run against the existing DES Studio Supabase project.
-- Adds SD-specific tables without touching any DES Studio tables.
-- All tables prefixed sd_ to avoid any collision.

-- ─────────────────────────────────────────────────────────────────────────────
-- MODELS
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_models (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete cascade not null,
  name        text not null default 'Untitled Model',
  description text not null default '',
  model_json  jsonb not null default '{}',
  is_public   boolean not null default false,
  tags        text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function sd_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists sd_models_updated_at on sd_models;
create trigger sd_models_updated_at
  before update on sd_models
  for each row execute function sd_set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- SCENARIOS
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_scenarios (
  id          uuid primary key default gen_random_uuid(),
  model_id    uuid references sd_models(id) on delete cascade not null,
  user_id     uuid references auth.users(id) on delete cascade not null,
  name        text not null,
  overrides   jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- RUNS
-- Immutable fields protected by trigger; written once at run initiation.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_runs (
  id                    uuid primary key default gen_random_uuid(),
  model_id              uuid references sd_models(id) on delete cascade not null,
  user_id               uuid references auth.users(id) on delete cascade not null,

  -- IMMUTABLE FIELDS — protected by trigger
  model_snapshot        jsonb not null,
  engine_version        text not null,
  prng_algorithm        text not null default 'mulberry32',
  base_seed             bigint not null,
  experiment_config     jsonb not null,
  results               jsonb,
  narrative_text        text,
  model_description_text text,
  run_at                timestamptz not null default now(),

  -- MUTABLE FIELDS
  run_label             text not null default '',
  notes                 text not null default '',
  archived              boolean not null default false
);

create or replace function sd_runs_immutable_check()
returns trigger language plpgsql as $$
begin
  if (old.model_snapshot    is distinct from new.model_snapshot    or
      old.engine_version    is distinct from new.engine_version    or
      old.prng_algorithm    is distinct from new.prng_algorithm    or
      old.base_seed         is distinct from new.base_seed         or
      old.experiment_config is distinct from new.experiment_config or
      old.run_at            is distinct from new.run_at) then
    raise exception 'sd_runs: immutable fields cannot be modified after insert';
  end if;
  if (old.results is not null and old.results is distinct from new.results) then
    raise exception 'sd_runs: results field cannot be modified after it has been set';
  end if;
  if (old.narrative_text is not null and old.narrative_text is distinct from new.narrative_text) then
    raise exception 'sd_runs: narrative_text cannot be modified after it has been set';
  end if;
  if (old.model_description_text is not null and old.model_description_text is distinct from new.model_description_text) then
    raise exception 'sd_runs: model_description_text cannot be modified after it has been set';
  end if;
  return new;
end;
$$;

drop trigger if exists sd_runs_immutability on sd_runs;
create trigger sd_runs_immutability
  before update on sd_runs
  for each row execute function sd_runs_immutable_check();

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────────────────────────────────────────

alter table sd_models    enable row level security;
alter table sd_scenarios enable row level security;
alter table sd_runs      enable row level security;

drop policy if exists "sd_models: owner full access" on sd_models;
drop policy if exists "sd_models: public read"        on sd_models;
drop policy if exists "sd_scenarios: owner full access" on sd_scenarios;
drop policy if exists "sd_runs: owner full access"    on sd_runs;

create policy "sd_models: owner full access"
  on sd_models for all using (auth.uid() = user_id);
create policy "sd_models: public read"
  on sd_models for select using (is_public = true);

create policy "sd_scenarios: owner full access"
  on sd_scenarios for all using (auth.uid() = user_id);

create policy "sd_runs: owner full access"
  on sd_runs for all using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

create index if not exists sd_models_user_id_idx     on sd_models(user_id);
create index if not exists sd_models_updated_at_idx  on sd_models(updated_at desc);
create index if not exists sd_runs_model_id_idx      on sd_runs(model_id);
create index if not exists sd_runs_user_id_idx       on sd_runs(user_id);
create index if not exists sd_runs_run_at_idx        on sd_runs(run_at desc);
create index if not exists sd_scenarios_model_id_idx on sd_scenarios(model_id);
