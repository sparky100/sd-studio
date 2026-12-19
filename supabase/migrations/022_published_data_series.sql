-- Published simulator: imported data series reach the page (ADR-047, DATA()).
--
-- DATA(series) reads an evidence record that holds the numbers. The page runs
-- the model in the visitor's browser, so the numbers an equation reads have to
-- be in the payload, exactly as the equations are. Until now evidence was
-- never sent unless the owner ticked "include evidence", and then without its
-- data points, so a published model that used DATA() would have failed to
-- validate on the page.
--
-- What changes, and nothing else:
--  - A record with a seriesName always sends its dataPoints, unit, between,
--    asOf, expectedUpdate and id. With "include evidence" off it sends nothing
--    more (no name, description, source or import details); with it on it
--    sends the whole record, as other evidence.
--  - Other evidence is sent, and stripped of its data points, only when the
--    owner shares evidence, as before.
--  - Nothing is sent for a model with no series and "include evidence" off.
--
-- Owners should know that publishing a model that uses DATA() publishes the
-- series' numbers. The page's own wording is a separate change.
--
-- NOT YET APPLIED to the SD Studio Supabase project (znkknldzdfajcrpabtmg):
-- apply it before publishing a model that uses DATA().

-- The payload from 019, with data series added (see the header above).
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
    'publicNotes', nullif(s.public_notes, ''),
    'exposedParams', s.exposed_params,
    'exposedOutputs', s.exposed_outputs,
    'headlineOutputs', s.headline_outputs,
    'resultsFingerprint', nullif(s.results_fingerprint, ''),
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
        order by sc.name, sc.created_at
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
            -- A data series (a record with a seriesName) is RUN by the page, so
            -- its numbers always travel, like the equations that read it. With
            -- "include evidence" off only the numbers and what an equation
            -- needs go: no name, description, source or import details. Other
            -- evidence is sent only when the owner shares it, without its
            -- data points; the count is kept.
            when kv.key = 'evidence' and jsonb_typeof(kv.value) = 'array' then coalesce((
              select jsonb_agg(
                case
                  when jsonb_typeof(ev) <> 'object' then ev
                  when nullif(ev ->> 'seriesName', '') is not null then
                    case when s.include_evidence then ev
                    else jsonb_strip_nulls(jsonb_build_object(
                      'id', ev -> 'id',
                      'type', 'data',
                      'seriesName', ev -> 'seriesName',
                      'unit', ev -> 'unit',
                      'between', ev -> 'between',
                      'asOf', ev -> 'asOf',
                      'expectedUpdate', ev -> 'expectedUpdate',
                      'dataPoints', ev -> 'dataPoints'
                    )) end
                  else
                    (ev - 'dataPoints') || jsonb_build_object(
                      'dataPointCount',
                      case when jsonb_typeof(ev -> 'dataPoints') = 'array'
                        then jsonb_array_length(ev -> 'dataPoints') else 0 end
                    )
                end
              )
              from jsonb_array_elements(kv.value) ev
              where s.include_evidence or nullif(ev ->> 'seriesName', '') is not null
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
          'outputGroups', 'causalLinks'
        )
        or (s.include_evidence and kv.key in ('evidence', 'assumptions', 'backingLinks'))
        -- Not shared, but it holds a data series: send those records only.
        or (kv.key = 'evidence' and jsonb_typeof(kv.value) = 'array' and exists (
          select 1 from jsonb_array_elements(kv.value) e where nullif(e ->> 'seriesName', '') is not null
        ))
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
