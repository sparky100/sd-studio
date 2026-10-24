-- Published simulator: carry the model's output groups.
--
-- "outputGroups" is the model's curated, ordered set of output sections
-- (engine/outputGroups.js). The Run settings editor writes it, and every
-- surface reads it through one accessor, so the Results table, the report,
-- the published page and the AI digest show the same sections in the same
-- order.
--
-- Without this key the published simulator would fall back to the model's
-- flat output list and render ungrouped, unordered outputs while the owner's
-- copy is grouped — the exact drift the accessor exists to prevent. Group
-- names are curation, like the ticked Output Variables, so they are sent by
-- default; they contain nothing that was private.
--
-- Additive and inert: until the app starts writing groups, a published model
-- simply has no key to send. Safe to apply ahead of the app deploy.
--
-- The rest of 013's rule stands: the model object is built from a fixed list
-- of keys, and a key not on the list is private. This restates the function
-- body from 014 with the one key added.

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
          'subscriptRanges', 'experimentDefaults', 'goals', 'subModels', 'sectors',
          'outputGroups'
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
