-- Published simulator: precomputed results in Supabase Storage.
--
-- At publish time the owner's browser runs the baseline and each case once
-- and uploads each run as one gzipped JSON file to the 'published-results'
-- bucket, at <model_id>/<fingerprint>/<run>.json.gz. The page reads them
-- instead of running them, when the fingerprint it computes matches the one
-- stored here. A changed model or setting makes the page run live again.
--
--  - results_fingerprint: the fingerprint of the stored set (null = none).
--  - get_published_simulator (restating 018's body) sends it as
--    resultsFingerprint, so the page can tell whether the set still matches.
--  - The bucket is public, as published results are public. Only the model's
--    owner (sd_models.user_id) can write or delete its files.
--
-- Applied to the SD Studio Supabase project (znkknldzdfajcrpabtmg) on
-- 2026-10-29, after the owner's approval.
-- The published_models table belongs to another app on this database and is
-- not touched here.

insert into storage.buckets (id, name, public)
values ('published-results', 'published-results', true)
on conflict (id) do nothing;

alter table public.sd_published_simulators
  add column if not exists results_fingerprint text;

-- Owners may write, replace and delete only the files under their own models.
create policy "published-results: owner writes"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'published-results'
    and (storage.foldername(name))[1] in (
      select m.id::text from public.sd_models m where m.user_id = auth.uid()
    )
  );

create policy "published-results: owner replaces"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'published-results'
    and (storage.foldername(name))[1] in (
      select m.id::text from public.sd_models m where m.user_id = auth.uid()
    )
  );

create policy "published-results: owner deletes"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'published-results'
    and (storage.foldername(name))[1] in (
      select m.id::text from public.sd_models m where m.user_id = auth.uid()
    )
  );

-- The payload from 018, with the fingerprint of the stored results added.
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
