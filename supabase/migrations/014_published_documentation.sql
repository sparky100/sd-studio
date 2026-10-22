-- Published simulator: the owner can choose to publish the Overview notes
-- and the evidence, and to offer visitors a documentation download.
--
-- Migration 013 sent visitors only what the simulator needs to run. The
-- notes and the evidence stayed private, because an owner who publishes
-- a model to a client has not agreed to hand over their working notes and
-- sources. That is still the default. It is now the owner's choice, made
-- separately for each, per simulator:
--
--   include_notes     the Overview notes                     (default off)
--   include_evidence  the evidence and assumption records,   (default off)
--                     the backing links that say what each
--                     one backs, and the causal links (a
--                     backing link can point at one)
--   offer_downloads   the page offers the model              (default on)
--                     documentation and the case comparison
--                     as PDFs; these are built from what the
--                     payload already carries, so they show
--                     nothing new
--
-- Both are read LIVE, like the rest of the model: an edit to the notes
-- reaches the published page the next time it is opened. The publish
-- panel says so beside each switch.
--
-- Evidence records go without their attached data series (dataPoints):
-- those can be a client's own figures, and the documentation needs only
-- how many points there are, which is sent as dataPointCount.
--
-- The rest of 013's rule stands: the model object is built from a fixed
-- list of keys, and a key not on the list is private.

alter table public.sd_published_simulators
  add column if not exists include_notes boolean not null default false,
  add column if not exists include_evidence boolean not null default false,
  add column if not exists offer_downloads boolean not null default true;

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
    'includesNotes', s.include_notes,
    'includesEvidence', s.include_evidence,
    'offerDownloads', s.offer_downloads,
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
        select jsonb_object_agg(
          kv.key,
          case
            -- Evidence without its data series; the count is kept.
            when kv.key = 'evidence' and jsonb_typeof(kv.value) = 'array' then coalesce((
              select jsonb_agg(
                case
                  when jsonb_typeof(ev) = 'object' then
                    (ev - 'dataPoints') || jsonb_build_object(
                      'dataPointCount',
                      case when jsonb_typeof(ev -> 'dataPoints') = 'array'
                        then jsonb_array_length(ev -> 'dataPoints') else 0 end
                    )
                  else ev
                end
              )
              from jsonb_array_elements(kv.value) ev
            ), '[]'::jsonb)
            else kv.value
          end
        )
        from jsonb_each(
          case when jsonb_typeof(m.model_json) = 'object' then m.model_json else '{}'::jsonb end
        ) kv
        where kv.key in (
          'stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions',
          'subscriptRanges', 'experimentDefaults', 'goals', 'subModels', 'sectors'
        )
        or (s.include_notes and kv.key = 'notes')
        or (s.include_evidence and kv.key in ('evidence', 'assumptions', 'backingLinks', 'causalLinks'))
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
