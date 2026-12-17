-- Self-hosting only: the shared "platform" objects Loop expects to find.
--
-- Loop's own migrations (supabase/migrations/001-021) assume a Supabase
-- project that already has the objects below, because the hosted Loop shares
-- its project with sibling apps (Flow, Lens) that created them (see
-- docs/decisions/ADR-012 and ADR-013). A brand-new project has none of them,
-- so run this file ONCE, before the migrations, on a fresh project.
--
-- Do NOT run it against a project that already has these objects (the hosted
-- simmodlr project): it is written for a clean slate and would change the
-- shared policies there.
--
-- What Loop uses, and why:
--   profiles             role (admin or not), display name, avatar initials/colour
--   is_platform_admin()  the admin gate used by RLS and the admin RPCs
--   feedback             the in-app Feedback button (rows tagged app_name='loop')
--   platform_config      key 'llm': AI provider/model/key, edited in Admin -> AI Settings
--   admin_audit_log      + log_admin_action(): best-effort log of admin config saves
--   get_signup_counts()  Admin -> Usage chart
--   des_models, projects empty stand-ins for the sibling apps' tables, which
--                        get_admin_app_usage() (migration 010) counts

-- ── Profiles ────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  email          text,
  full_name      text,
  display_name   text,
  initials       text,
  color          text not null default '#06b6d4',
  role           text not null default 'user' check (role in ('user', 'admin')),
  plan           text not null default 'free',
  suspended      boolean not null default false,
  suspended_at   timestamptz,
  signup_at      timestamptz,
  last_active_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create or replace function public.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = uid and role = 'admin');
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin(auth.uid());
$$;

-- A profile row for every new account (and keep its email in step).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  _name   text := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1));
  _colors text[] := array['#06b6d4','#f59e0b','#8b5cf6','#3fb950','#f87171','#f0883e','#a78bfa','#34d399'];
begin
  insert into public.profiles (id, email, full_name, initials, color, signup_at)
  values (
    new.id, new.email, _name, upper(left(_name, 1)),
    _colors[(abs(hashtext(new.id::text)) % array_length(_colors, 1)) + 1],
    coalesce(new.created_at, now())
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function public.handle_new_user();

-- Only an admin may change role or suspension. Statements with no signed-in
-- user (the SQL editor, the service role) are allowed, so you can make the
-- first admin by hand; row security already stops anonymous API callers.
create or replace function public.guard_profile_privileged_columns()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.is_admin(auth.uid()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if coalesce(new.role, 'user') <> 'user' or coalesce(new.suspended, false) or new.suspended_at is not null then
      raise exception 'Only admins may set role/suspended' using errcode = '42501';
    end if;
  elsif new.role is distinct from old.role
     or new.suspended is distinct from old.suspended
     or new.suspended_at is distinct from old.suspended_at then
    raise exception 'Only admins may change role/suspended' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_privileged_columns on public.profiles;
create trigger guard_profile_privileged_columns
  before insert or update on public.profiles
  for each row execute function public.guard_profile_privileged_columns();

create or replace function public.profiles_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.last_active_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.profiles_touch();

alter table public.profiles enable row level security;

-- Loop only ever reads the signed-in user's own profile; admins read all
-- through the security-definer admin functions as well as directly.
drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_platform_admin());

drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles: update own or admin" on public.profiles;
create policy "profiles: update own or admin" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_platform_admin())
  with check (id = auth.uid() or public.is_platform_admin());

-- ── Feedback ────────────────────────────────────────────────────────────────
create table if not exists public.feedback (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  user_id       uuid references auth.users(id) on delete set null,
  app_name      text,
  category      text not null,
  message       text not null,
  account_email text,
  reply_email   text,
  app_version   text,
  page_context  text,
  user_agent    text,
  status        text not null default 'new'
);

alter table public.feedback enable row level security;

drop policy if exists "feedback: users submit their own" on public.feedback;
create policy "feedback: users submit their own" on public.feedback
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "feedback: admins read" on public.feedback;
create policy "feedback: admins read" on public.feedback
  for select to authenticated using (public.is_platform_admin());

drop policy if exists "feedback: admins update" on public.feedback;
create policy "feedback: admins update" on public.feedback
  for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

-- ── Platform config (key 'llm' is the AI settings) ──────────────────────────
-- The llm-proxy edge function reads key 'llm' with the service role key:
-- {"provider":"anthropic","model":"...","apiKey":"...","temperature":0.3,
--  "rateLimitPerHour":25,"maxTokensPerRun":8192,"buildModel":"...","buildMaxTokensPerRun":16000}
-- Every field is optional; with no row the function falls back to its
-- environment secrets (ANTHROPIC_API_KEY, LLM_MODEL, ...).
create table if not exists public.platform_config (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.platform_config enable row level security;

drop policy if exists "platform_config: admins read" on public.platform_config;
create policy "platform_config: admins read" on public.platform_config
  for select to authenticated using (public.is_platform_admin());

drop policy if exists "platform_config: admins insert" on public.platform_config;
create policy "platform_config: admins insert" on public.platform_config
  for insert to authenticated with check (public.is_platform_admin());

drop policy if exists "platform_config: admins update" on public.platform_config;
create policy "platform_config: admins update" on public.platform_config
  for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

-- ── Admin audit log ─────────────────────────────────────────────────────────
create table if not exists public.admin_audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid not null,
  action     text not null,
  target_id  uuid,
  target_key text,
  old_value  text,
  new_value  text,
  created_at timestamptz not null default now()
);

alter table public.admin_audit_log enable row level security;

drop policy if exists "admin_audit_log: admins read" on public.admin_audit_log;
create policy "admin_audit_log: admins read" on public.admin_audit_log
  for select to authenticated using (public.is_platform_admin());

create or replace function public.log_admin_action(
  p_action text, p_target_id uuid default null, p_target_key text default null,
  p_old_value text default null, p_new_value text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'permission denied: admin only';
  end if;
  insert into public.admin_audit_log (actor_id, action, target_id, target_key, old_value, new_value)
  values (auth.uid(), p_action, p_target_id, p_target_key, p_old_value, p_new_value);
end;
$$;

-- ── Admin -> Usage ──────────────────────────────────────────────────────────
create or replace function public.get_signup_counts(p_days integer default 30)
returns table (day date, count bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception 'permission denied: admin only';
  end if;
  return query
    select date_trunc('day', p.signup_at)::date, count(*)::bigint
    from public.profiles p
    where p.signup_at >= current_date - (p_days || ' days')::interval
    group by 1 order by 1;
end;
$$;

-- Empty stand-ins for the sibling apps' tables, so get_admin_app_usage()
-- (migration 010) runs; their Flow and Lens columns just read 0.
create table if not exists public.des_models (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid, updated_at timestamptz
);
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid, updated_at timestamptz
);
alter table public.des_models enable row level security;
alter table public.projects enable row level security;

revoke all on function public.log_admin_action(text, uuid, text, text, text) from public, anon;
revoke all on function public.get_signup_counts(integer) from public, anon;
grant execute on function public.log_admin_action(text, uuid, text, text, text) to authenticated;
grant execute on function public.get_signup_counts(integer) to authenticated;
