-- Platform roles (admin gating) and in-app feedback submission.
-- Mirrors the architecture documented in the sibling DES Studio app's
-- ADR-008-platform-roles-saas-llm-configuration.md: profiles.role is the
-- single source of truth for platform role, separate from model-level
-- owner/editor/viewer access (sd_model_collaborators). Admin promotion is
-- intentionally NOT self-service from the browser — it must happen through
-- a trusted path (Supabase dashboard/SQL, or a future protected admin API).

-- ── profiles ─────────────────────────────────────────────────────────────
-- SD Studio had no profiles table until now; sd_models.user_id references
-- auth.users directly. This adds the minimal platform-role layer without
-- touching that existing ownership model.
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  role       text not null default 'user',
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('user', 'admin'));
  end if;
end $$;

alter table public.profiles enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
on public.profiles for select
to authenticated
using (id = auth.uid());

-- SECURITY DEFINER to avoid recursive RLS if any future policy elsewhere
-- needs to branch on admin status (same pattern as sd_is_collaborator —
-- see ADR-011-collaboration.md's addendum).
create or replace function public.sd_is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;
revoke execute on function public.sd_is_platform_admin() from public, anon;
grant execute on function public.sd_is_platform_admin() to authenticated;

-- Auto-create a profile row for every new signup.
create or replace function public.sd_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists sd_on_auth_user_created on auth.users;
create trigger sd_on_auth_user_created
  after insert on auth.users
  for each row execute function public.sd_handle_new_user();

-- Backfill: give every existing user a profile row (the trigger above only
-- fires for signups from this point forward).
insert into public.profiles (id)
select id from auth.users
where id not in (select id from public.profiles)
on conflict (id) do nothing;

-- ── feedback ─────────────────────────────────────────────────────────────
create table if not exists public.sd_feedback (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  user_id      uuid references auth.users(id) on delete set null,
  account_email text,
  category     text not null check (category in ('bug', 'feature', 'question', 'other')),
  message      text not null check (char_length(message) between 10 and 2000),
  reply_email  text,
  app_version  text,
  page_context text,
  status       text not null default 'new' check (status in ('new', 'reviewed'))
);

alter table public.sd_feedback enable row level security;

drop policy if exists "Users can submit feedback" on public.sd_feedback;
create policy "Users can submit feedback"
on public.sd_feedback for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Admins can read feedback" on public.sd_feedback;
create policy "Admins can read feedback"
on public.sd_feedback for select
to authenticated
using (public.sd_is_platform_admin());

drop policy if exists "Admins can update feedback status" on public.sd_feedback;
create policy "Admins can update feedback status"
on public.sd_feedback for update
to authenticated
using (public.sd_is_platform_admin())
with check (public.sd_is_platform_admin());
