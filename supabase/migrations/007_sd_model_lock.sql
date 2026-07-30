-- SD Studio: per-model lock (read-only toggle), mirroring the lock button
-- on Lens's model card. Locking blocks further content edits at the DB
-- layer too, regardless of which app or collaborator role is writing —
-- not just a UI-level affordance.

alter table sd_models add column if not exists is_locked boolean not null default false;

create or replace function sd_models_lock_check()
returns trigger language plpgsql as $$
begin
  if old.is_locked and new.is_locked and (
    new.model_json  is distinct from old.model_json or
    new.name        is distinct from old.name or
    new.description is distinct from old.description
  ) then
    raise exception 'sd_models: model is locked and cannot be edited';
  end if;
  return new;
end;
$$;

drop trigger if exists sd_models_lock_check on sd_models;
create trigger sd_models_lock_check
  before update on sd_models
  for each row execute function sd_models_lock_check();
