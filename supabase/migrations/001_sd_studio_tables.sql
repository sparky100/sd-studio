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

-- Auto-update updated_at on every save
create or replace function sd_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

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
  overrides   jsonb not null default '{}',  -- constant overrides: {constantId: value}
  created_at  timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- RUNS
-- Critical: model_snapshot is the verbatim model JSON at run time.
-- Immutable fields are protected by the trigger below.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_runs (
  id                    uuid primary key default gen_random_uuid(),
  model_id              uuid references sd_models(id) on delete cascade not null,
  user_id               uuid references auth.users(id) on delete cascade not null,

  -- IMMUTABLE FIELDS — protected by trigger, written once at run time
  model_snapshot        jsonb not null,     -- verbatim copy of model_json at run initiation
  engine_version        text not null,      -- e.g. '0.1.0' from VITE_ENGINE_VERSION
  prng_algorithm        text not null default 'mulberry32',
  base_seed             bigint not null,
  experiment_config     jsonb not null,     -- {stopTime, dt, integrationMethod, warmupPeriod, scenarioId, sensitivityConfig}
  results               jsonb,              -- complete time-series for all output variables; null while running
  narrative_text        text,               -- LLM narrative — stored at run completion
  model_description_text text,             -- LLM model description — stored at run completion
  run_at                timestamptz not null default now(),

  -- MUTABLE FIELDS — user may edit after run completes
  run_label             text not null default '',  -- auto-assigned if blank (see application logic)
  notes                 text not null default '',
  archived              boolean not null default false
);

-- Immutability trigger: prevents modification of protected fields after insert
create or replace function sd_runs_immutable_check()
returns trigger language plpgsql as $$
begin
  -- Allow updates to mutable fields only
  if (old.model_snapshot    is distinct from new.model_snapshot    or
      old.engine_version    is distinct from new.engine_version    or
      old.prng_algorithm    is distinct from new.prng_algorithm    or
      old.base_seed         is distinct from new.base_seed         or
      old.experiment_config is distinct from new.experiment_config or
      old.run_at            is distinct from new.run_at) then
    raise exception 'sd_runs: immutable fields (model_snapshot, engine_version, prng_algorithm, base_seed, experiment_config, run_at) cannot be modified after insert';
  end if;
  -- results, narrative_text, model_description_text may be updated
  -- once after insert (from null to value) but not subsequently changed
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

create trigger sd_runs_immutability
  before update on sd_runs
  for each row execute function sd_runs_immutable_check();

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────────────────────────────────────────

alter table sd_models    enable row level security;
alter table sd_scenarios enable row level security;
alter table sd_runs      enable row level security;

-- sd_models policies
create policy "sd_models: owner full access"
  on sd_models for all using (auth.uid() = user_id);
create policy "sd_models: public read"
  on sd_models for select using (is_public = true);

-- sd_scenarios policies
create policy "sd_scenarios: owner full access"
  on sd_scenarios for all using (auth.uid() = user_id);

-- sd_runs policies
create policy "sd_runs: owner full access"
  on sd_runs for all using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

create index if not exists sd_models_user_id_idx    on sd_models(user_id);
create index if not exists sd_models_updated_at_idx on sd_models(updated_at desc);
create index if not exists sd_runs_model_id_idx     on sd_runs(model_id);
create index if not exists sd_runs_user_id_idx      on sd_runs(user_id);
create index if not exists sd_runs_run_at_idx       on sd_runs(run_at desc);
create index if not exists sd_scenarios_model_id_idx on sd_scenarios(model_id);
