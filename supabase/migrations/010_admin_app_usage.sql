-- Admin → Users and Usage (Loop). One read-only, admin-only function giving,
-- per user: sign-up and last activity, their Loop usage (models, runs, runs in
-- the last 30 days, last Loop activity) and how much they use the sibling
-- apps on this shared project (Flow models, Lens projects).
--
-- The existing get_admin_user_stats() (Flow's, also used by Lens) counts only
-- Flow models and runs, so it can't show Loop usage; this sits beside it
-- rather than changing what Flow's and Lens's panels show.
--
-- last_active_at is the latest of the profile's own last_active_at (bumped
-- when the profile row changes) and the user's latest model or run in any
-- app, since using an app doesn't necessarily touch the profile.
--
-- Same gate as the others: is_platform_admin(), else an exception.

create or replace function public.get_admin_app_usage()
returns table (
  id               uuid,
  email            text,
  role             text,
  plan             text,
  suspended        boolean,
  signup_at        timestamptz,
  last_active_at   timestamptz,
  loop_models      bigint,
  loop_runs        bigint,
  loop_runs_30d    bigint,
  loop_last_active timestamptz,
  flow_models      bigint,
  lens_projects    bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'permission denied: admin only';
  end if;
  return query
    select
      p.id, p.email, p.role, p.plan, p.suspended, p.signup_at,
      greatest(p.last_active_at, lm.last_at, lr.last_at, fm.last_at, lp.last_at) as last_active_at,
      coalesce(lm.n, 0)::bigint, coalesce(lr.n, 0)::bigint, coalesce(lr.n30, 0)::bigint,
      greatest(lm.last_at, lr.last_at) as loop_last_active,
      coalesce(fm.n, 0)::bigint, coalesce(lp.n, 0)::bigint
    from public.profiles p
    left join lateral (select count(*) n, max(updated_at) last_at from public.sd_models m where m.user_id = p.id) lm on true
    left join lateral (select count(*) n, count(*) filter (where r.run_at >= now() - interval '30 days') n30, max(r.run_at) last_at from public.sd_runs r where r.user_id = p.id) lr on true
    left join lateral (select count(*) n, max(updated_at) last_at from public.des_models d where d.owner_id = p.id) fm on true
    left join lateral (select count(*) n, max(updated_at) last_at from public.projects pr where pr.user_id = p.id) lp on true
    order by p.signup_at desc nulls last;
end;
$$;

revoke all on function public.get_admin_app_usage() from public, anon;
grant execute on function public.get_admin_app_usage() to authenticated;
