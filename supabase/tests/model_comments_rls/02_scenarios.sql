-- sd_scenarios as migrations 001, 003 and 009 leave it, so 021 can be tested.
create table sd_scenarios (
  id          uuid primary key default gen_random_uuid(),
  model_id    uuid references sd_models(id) on delete cascade not null,
  user_id     uuid references auth.users(id) on delete cascade not null,
  name        text not null,
  overrides   jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  description text
);
alter table sd_scenarios enable row level security;
create policy "sd_scenarios: owner full access" on sd_scenarios for all using (auth.uid() = user_id);
create policy "sd_scenarios: collaborator read" on sd_scenarios for select using (sd_is_collaborator(model_id, 'viewer'));
create policy "sd_scenarios: collaborator editor write" on sd_scenarios for insert with check (sd_is_collaborator(model_id, 'editor'));
