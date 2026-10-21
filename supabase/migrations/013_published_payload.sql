-- Published simulator: send a visitor only what the simulator needs to run.
--
-- Migrations 011/012 put the WHOLE model_json in the public payload. A
-- published model's equations have to reach the visitor's browser (the
-- engine runs there), and the owner is told so before publishing. But
-- model_json carries much more than the equations: the Overview notes,
-- the evidence and assumption records, the backing links, the model's
-- test suite, loop names, the canvas layout. None of that is used by the
-- simulator, and an owner publishing a model to a client has not agreed
-- to hand over their working notes and sources.
--
-- So the model object in the payload is now built from a FIXED LIST of
-- top-level keys — the ones the engine, the validator and the simulator
-- page read. Anything not on the list stays private, including any key a
-- future version of the app adds to model_json: a new field is private
-- until someone decides it should be published.
--
--   stocks, flows, auxiliaries, constants, tableFunctions, subscriptRanges
--       the model itself (what the engine and the validator read)
--   experimentDefaults   the run settings (horizon, DT, seed, outputs,
--                        slider bounds and hidden sliders)
--   goals                the goals the simulator reports
--   subModels, sectors   the slider grouping headings
--
-- The keys are copied only when present (jsonb_object_agg over
-- jsonb_each), never as null: the client destructures `stocks = []`, and
-- a default does not apply to null.
--
-- The model's is_public flag is added too, so the page offers "Open in
-- Loop / Make a copy" only when a visitor could actually open the model.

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
    -- The published cases, read live from sd_scenarios (see 012).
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
      'is_public', coalesce(m.is_public, false),
      'model_json', coalesce((
        select jsonb_object_agg(kv.key, kv.value)
        from jsonb_each(
          case when jsonb_typeof(m.model_json) = 'object' then m.model_json else '{}'::jsonb end
        ) kv
        where kv.key in (
          'stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions',
          'subscriptRanges', 'experimentDefaults', 'goals', 'subModels', 'sectors'
        )
      ), '{}'::jsonb)
    )
  )
  from public.sd_published_simulators s
  join public.sd_models m on m.id = s.model_id
  where s.model_id = p_model_id
    and s.enabled;
$$;

revoke all on function public.get_published_simulator(uuid) from public;
grant execute on function public.get_published_simulator(uuid) to anon, authenticated;
