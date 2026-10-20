-- Published simulator (Loop). A public, interactive view of one model at a
-- stable URL — the thing a consultant can put in an email.
--
-- Why a separate table, and not a flag on sd_models:
--
--   sd_models.is_public means "browseable in the Public Models library, by
--   any signed-in user, who can then open it read-only and copy it". That is
--   a catalogue entry. A published simulator is a different act: a live,
--   interactive page for a client, at a link that can be embedded in
--   someone else's deck. An author may well want one without the other.
--
-- The read path is deliberately narrow. The table itself has NO select
-- policy for anon or authenticated — only the owner can read or write it.
-- The public read is a single SECURITY DEFINER function that returns a
-- sanitised payload for ENABLED simulators only, so an unprivileged caller
-- cannot enumerate the table, cannot read another owner's simulator
-- settings, and cannot read a model that has not been published.
--
-- The model itself is carried in the payload because the simulator runs
-- the model in the browser: the engine is client-side (a Web Worker), so
-- there is no server-side run to call. That means publishing makes the
-- model's equations readable by anyone with the link — which is the
-- point (Vensim's Model Reader and isee's Player do the same), and the
-- owner is told so explicitly before they publish.

create table if not exists public.sd_published_simulators (
  id               uuid primary key default gen_random_uuid(),
  model_id         uuid not null unique references public.sd_models(id) on delete cascade,
  title            text not null default '',
  description      text not null default '',
  -- Variable ids, not names: the ids are stable across a rename, and the
  -- simulator resolves them against the model it loads.
  exposed_params   jsonb not null default '[]'::jsonb,
  exposed_outputs  jsonb not null default '[]'::jsonb,
  enabled          boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists sd_published_simulators_model_id_idx
  on public.sd_published_simulators (model_id);

alter table public.sd_published_simulators enable row level security;

-- Owner-only. The model's owner is the model's user_id, not the
-- collaborator roles: publishing a model to the world is the owner's call,
-- and an editor collaborator does not get to do it.
create policy "sd_published_simulators: owner manages"
  on public.sd_published_simulators
  for all
  using (
    exists (
      select 1 from public.sd_models m
      where m.id = model_id and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.sd_models m
      where m.id = model_id and m.user_id = auth.uid()
    )
  );

-- Keep updated_at honest without making every writer remember to.
create or replace function public.sd_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists sd_published_simulators_touch on public.sd_published_simulators;
create trigger sd_published_simulators_touch
  before update on public.sd_published_simulators
  for each row execute function public.sd_touch_updated_at();

-- The public read. Everything an unprivileged caller can learn about a
-- published simulator comes through here, and only for simulators that are
-- enabled.
--
-- Returns jsonb rather than a table so the payload's shape is fixed in
-- one place (the client reads .model, .title, .exposedParams, …) instead
-- of being spread across a row's columns.
create or replace function public.get_published_simulator(p_model_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'modelId', s.model_id,
    'title', nullif(s.title, ''),
    'description', nullif(s.description, ''),
    'exposedParams', s.exposed_params,
    'exposedOutputs', s.exposed_outputs,
    'model', jsonb_build_object(
      'id', m.id,
      'name', m.name,
      'description', m.description,
      'model_json', m.model_json
    )
  )
  from public.sd_published_simulators s
  join public.sd_models m on m.id = s.model_id
  where s.model_id = p_model_id
    and s.enabled;
$$;

revoke all on function public.get_published_simulator(uuid) from public;
grant execute on function public.get_published_simulator(uuid) to anon, authenticated;
