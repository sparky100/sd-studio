-- Proposals (Loop): a proposal is a scenario with a status. A reader saves
-- changed values with a reason; the model owner compares them with the
-- baseline and adopts or declines. See docs/decisions/ADR-046-scenario-proposals.md.
--
-- Depends on 003 (sd_is_collaborator) and 020 (sd_comment_role).
--
-- Two gaps in sd_scenarios' existing rules have to close for this to work:
--   * only the scenario's own user_id could read or change it, so the model
--     OWNER could not even see a scenario written by an editor, let alone a
--     viewer's proposal;
--   * viewers could not insert scenarios at all.
--
-- IMPORTANT: verify against a staging project with real sessions (owner,
-- editor, viewer, non-collaborator) before applying — see
-- supabase/tests/model_comments_rls/ for the local stand-in, which also
-- covers this migration.

alter table sd_scenarios
  add column if not exists proposed_by      uuid references auth.users(id) on delete set null,
  add column if not exists proposal_status  text check (proposal_status in ('open','adopted','declined','withdrawn')),
  add column if not exists decided_by       uuid references auth.users(id) on delete set null,
  add column if not exists decided_at       timestamptz,
  add column if not exists decision_note    text check (decision_note is null or char_length(decision_note) <= 2000),
  -- sd_models.row_version the proposer was looking at, to flag a stale proposal
  add column if not exists base_row_version integer,
  -- who proposed it, as text: proposed_by goes null if that account is deleted
  add column if not exists proposed_by_email text;

create index if not exists sd_scenarios_model_proposal_idx on sd_scenarios (model_id, proposal_status);

-- ─────────────────────────────────────────────────────────────────────────────
-- Visibility and insert
-- ─────────────────────────────────────────────────────────────────────────────

-- 001's "owner full access" policy is `for all using (auth.uid() = user_id)`
-- with no WITH CHECK, so Postgres reuses the USING test for inserts: any
-- signed-in user could attach a scenario to ANY model id as long as it carried
-- their own user_id. With the owner's new read access below that would put
-- strangers' scenarios in front of the owner, so the policy now also checks
-- that the writer has a real relation to the model: owner or editor for an
-- ordinary scenario, any current collaborator for their own proposal.
drop policy if exists "sd_scenarios: owner full access" on sd_scenarios;
create policy "sd_scenarios: owner full access"
  on sd_scenarios for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      sd_comment_role(model_id) in ('owner', 'editor')
      or (proposed_by = auth.uid() and sd_comment_role(model_id) is not null)
    )
  );

drop policy if exists "sd_scenarios: model owner read"   on sd_scenarios;
drop policy if exists "sd_scenarios: collaborator propose" on sd_scenarios;

-- The model's owner sees every scenario on it, whoever wrote it.
create policy "sd_scenarios: model owner read"
  on sd_scenarios for select
  using (exists (select 1 from sd_models m where m.id = model_id and m.user_id = auth.uid()));

-- Any collaborator may open a proposal (as themselves, status open). Editors
-- already insert ordinary scenarios (003); this adds viewers, and only for
-- proposals.
create policy "sd_scenarios: collaborator propose"
  on sd_scenarios for insert
  with check (
    sd_is_collaborator(model_id, 'viewer')
    and user_id = auth.uid()
    and proposed_by = auth.uid()
    and proposal_status = 'open'
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- Guard trigger: what policies cannot express.
--   * a proposal is always inserted open and as its author;
--   * the proposal columns never change by a plain update — the owner decides
--     through decide_proposal(), the proposer may only withdraw their own
--     open proposal;
--   * a decided or withdrawn proposal is frozen;
--   * an ordinary scenario can never be turned into a proposal, or back.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function sd_scenarios_proposal_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.proposed_by is null and new.proposal_status is null then
      -- an ordinary scenario: the proposal columns must be empty
      if new.decided_by is not null or new.decided_at is not null or new.decision_note is not null then
        raise exception 'An ordinary scenario cannot carry a decision';
      end if;
      return new;
    end if;
    if new.proposed_by is distinct from auth.uid() or new.proposal_status is distinct from 'open' then
      raise exception 'A proposal must be opened by its author with status open';
    end if;
    new.decided_by := null; new.decided_at := null; new.decision_note := null;
    new.proposed_by_email := coalesce(auth.jwt() ->> 'email', '');
    return new;
  end if;

  if new.proposed_by is distinct from old.proposed_by
     or new.proposed_by_email is distinct from old.proposed_by_email
     or new.base_row_version is distinct from old.base_row_version
     or new.model_id <> old.model_id then
    raise exception 'The author, model and base version of a scenario cannot change';
  end if;

  if old.proposal_status is null then
    if new.proposal_status is not null or new.decided_by is not null or new.decided_at is not null or new.decision_note is not null then
      raise exception 'An ordinary scenario cannot become a proposal';
    end if;
    return new;
  end if;

  -- From here on the row is a proposal.
  if current_setting('sd.deciding', true) = 'on' then
    return new; -- decide_proposal() has already checked who and what
  end if;

  if old.proposal_status <> 'open' then
    raise exception 'A % proposal cannot be changed', old.proposal_status;
  end if;
  if new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at
     or new.decision_note is distinct from old.decision_note then
    raise exception 'Only the model owner can record a decision';
  end if;
  if new.proposal_status is distinct from old.proposal_status then
    if new.proposal_status <> 'withdrawn' or old.proposed_by is distinct from auth.uid() then
      raise exception 'A proposal can only be withdrawn by its author; the owner decides through decide_proposal()';
    end if;
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function sd_scenarios_proposal_guard() from public, anon, authenticated;

drop trigger if exists sd_scenarios_proposal_guard on sd_scenarios;
create trigger sd_scenarios_proposal_guard
  before insert or update on sd_scenarios
  for each row execute function sd_scenarios_proposal_guard();

-- A decided proposal is a record of what was agreed; only the model owner may
-- delete it (an open or withdrawn one its author may still remove).
create or replace function sd_scenarios_proposal_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.proposal_status in ('adopted','declined')
     and not exists (select 1 from sd_models m where m.id = old.model_id and m.user_id = auth.uid()) then
    raise exception 'Only the model owner can delete a decided proposal';
  end if;
  return old;
end;
$$;

revoke execute on function sd_scenarios_proposal_delete_guard() from public, anon, authenticated;

drop trigger if exists sd_scenarios_proposal_delete_guard on sd_scenarios;
create trigger sd_scenarios_proposal_delete_guard
  before delete on sd_scenarios
  for each row execute function sd_scenarios_proposal_delete_guard();

-- ─────────────────────────────────────────────────────────────────────────────
-- The owner's decision. Only the model's owner may call it, and only on an
-- open proposal. The client applies the adopted values to the model first (a
-- compare-and-swap save, ADR-023) and records the decision after, so a failed
-- save leaves the proposal open to try again.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function decide_proposal(p_id uuid, p_status text, p_note text default null)
returns sd_scenarios language plpgsql security definer set search_path = public as $$
declare
  v_row sd_scenarios;
begin
  if p_status not in ('adopted','declined') then
    raise exception 'A decision is adopted or declined';
  end if;
  select * into v_row from sd_scenarios where id = p_id for update;
  if not found or v_row.proposal_status is null then
    raise exception 'No such proposal';
  end if;
  if not exists (select 1 from sd_models m where m.id = v_row.model_id and m.user_id = auth.uid()) then
    raise exception 'Only the model owner can decide a proposal';
  end if;
  if v_row.proposal_status <> 'open' then
    raise exception 'This proposal is already %', v_row.proposal_status;
  end if;
  perform set_config('sd.deciding', 'on', true);
  update sd_scenarios
     set proposal_status = p_status, decided_by = auth.uid(), decided_at = now(),
         decision_note = nullif(btrim(p_note), '')
   where id = p_id
   returning * into v_row;
  perform set_config('sd.deciding', 'off', true);
  return v_row;
end;
$$;

revoke execute on function decide_proposal(uuid, text, text) from public, anon;
grant  execute on function decide_proposal(uuid, text, text) to authenticated;
