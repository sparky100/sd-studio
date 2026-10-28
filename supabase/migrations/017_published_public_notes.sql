-- Published simulator: a notes field the publisher writes for visitors.
--
-- The Overview notes are the modeller's working material (21k characters
-- on the yardstick model) and are no longer sent to visitors at all. The
-- publisher writes a separate "About this model" text here, and that text
-- is the only notes content a visitor gets. Empty means nothing is shown.
--
--  - public_notes: the visitor-facing text, plain Markdown.
--  - include_notes (migration 014) is left in place but no longer read.
--    Dropping it can wait until nothing depends on it.
--  - get_published_simulator (restating 016's body) sends publicNotes at
--    the top level, and stops sending the Overview 'notes' key.
--
-- Not applied yet. Apply on the Supabase project after review.

alter table public.sd_published_simulators
  add column if not exists public_notes text not null default '';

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
          'outputGroups', 'causalLinks'
        )
        or (s.include_evidence and kv.key in ('evidence', 'assumptions', 'backingLinks'))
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
