-- Published cases (Loop). The model's saved scenarios, published as named
-- cases a visitor can select on the public simulator page.
--
-- Why cases and not more sliders:
--
--   The sliders are the toy; the scenarios are the deliverable. A client
--   does not want to explore a parameter space — they want the cases the
--   consultant ran for them, with the reasons, and the results. The
--   scenario's name and description are the prose that goes in a deck.
--
--   Loop already has scenarios (sd_scenarios) and the ScenarioPanel, and
--   the engine already runs them. This is the existing capability over a
--   public surface, not a new domain concept. It also surfaces a feature
--   that is close to invisible today.
--
-- The exposed list holds SCENARIO IDS, not a copy of the scenarios:
--
--   - One truth. Edit a scenario in the app and the published case
--     changes with it. A snapshot would drift from the model it belongs
--     to, and the drift would be invisible.
--   - The ids are stable across a rename, and a deleted scenario simply
--     stops appearing in the public payload.
--
-- The public read is still the single SECURITY DEFINER function, and the
-- table still has no anon or authenticated select policy. This migration
-- only adds a column and widens that function's payload.

alter table public.sd_published_simulators
  add column if not exists exposed_scenarios jsonb not null default '[]'::jsonb;

-- The public read. Everything an unprivileged caller can learn about a
-- published simulator comes through here, and only for simulators that are
-- enabled.
--
-- Returns jsonb rather than a table so the payload's shape is fixed in
-- one place (the client reads .model, .title, .exposedParams,
-- .exposedScenarios, …) instead of being spread across a row's columns.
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
    -- The published cases, read live from sd_scenarios so the published
    -- simulator and the author's own scenarios never disagree.
    --
    -- The jsonb_typeof guard is deliberate: exposed_scenarios is written
    -- by the app, but a hand-edited row with a non-array value would
    -- otherwise make jsonb_array_elements_text raise and take the whole
    -- public read down with it.
    'exposedScenarios', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', sc.id,
          'name', sc.name,
          'description', sc.description,
          'overrides', sc.overrides
        )
        order by sc.created_at
      )
      from public.sd_scenarios sc
      where sc.model_id = s.model_id
        and exists (
          select 1
          from jsonb_array_elements_text(
            case
              when jsonb_typeof(s.exposed_scenarios) = 'array'
                then s.exposed_scenarios
              else '[]'::jsonb
            end
          ) e
          where e = sc.id::text
        )
    ), '[]'::jsonb),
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
