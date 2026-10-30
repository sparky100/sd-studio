do $$ begin create role anon nologin; exception when duplicate_object then null; end $$; do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub','')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims', true)::jsonb $$;
grant usage on schema auth to authenticated, anon; grant usage on schema public to authenticated, anon;
create table sd_models (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), name text);
alter table sd_models enable row level security;
create policy "owner" on sd_models for all using (auth.uid()=user_id);
