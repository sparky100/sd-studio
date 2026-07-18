-- SD Studio: security hardening follow-up, written after applying
-- 002_sd_model_versions.sql and 003_sd_model_collaborators.sql to the live
-- project and reviewing Supabase's security advisor output. See
-- docs/decisions/ADR-011-collaboration.md.

-- sd_is_collaborator is a SECURITY DEFINER function meant to be used only
-- inside RLS policy predicates — it should never be directly callable as a
-- public REST RPC endpoint (PostgREST auto-exposes every public-schema
-- function by default, and the advisor flagged it as callable by both
-- `anon` and `authenticated` via /rest/v1/rpc/sd_is_collaborator). Restrict
-- EXECUTE to `authenticated` only — sufficient for RLS policy evaluation on
-- the four tables that reference it, and removes the anon-callable surface.
revoke execute on function public.sd_is_collaborator(uuid, text) from public;
grant  execute on function public.sd_is_collaborator(uuid, text) to authenticated;

-- Pin search_path on the immutability-check trigger functions — a mutable
-- search_path on a trigger function is a schema-hijacking vector (the
-- advisor flags this as function_search_path_mutable). This affects two
-- functions: sd_model_versions_immutable_check (new in 002, this migration
-- closes the gap it shipped with) and sd_runs_immutable_check (predates
-- this migration set, same exact gap flagged by the same advisor check —
-- fixed here too since it's the identical one-line change).

create or replace function sd_model_versions_immutable_check()
returns trigger language plpgsql set search_path = public as $$
begin
  if (old.model_json is distinct from new.model_json or
      old.created_at is distinct from new.created_at) then
    raise exception 'sd_model_versions: immutable fields cannot be modified after insert';
  end if;
  return new;
end;
$$;

create or replace function sd_runs_immutable_check()
returns trigger language plpgsql set search_path = public as $$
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
