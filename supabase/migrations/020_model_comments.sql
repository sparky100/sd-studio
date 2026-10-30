-- Model comments (Loop). Threads anchored to the thing being discussed — a
-- variable, assumption, evidence record, causal link, scenario or proposal —
-- with replies, resolve, and a "challenge" kind for disputing an assumption.
-- See docs/decisions/ADR-045-model-comments.md.
--
-- Why a table and not model_json: only owners and editors can write
-- sd_models, every save is a compare-and-swap on row_version (ADR-023), and
-- anything in model_json is public once the model is published (ADR-039).
-- Comments from viewers would conflict with saves and leak.
--
-- IMPORTANT: these policies cannot be exercised by the Vitest suite (it mocks
-- the Supabase client). Verify against a staging project with four sessions —
-- owner, editor, viewer, and a non-collaborator — before applying to
-- production (see ADR-011's Trade-offs).

create table if not exists sd_model_comments (
  id                uuid primary key default gen_random_uuid(),
  model_id          uuid not null references sd_models(id) on delete cascade,
  -- null for the first comment of a thread; replies point at that root
  parent_id         uuid references sd_model_comments(id) on delete cascade,
  author_id         uuid not null references auth.users(id) on delete cascade,
  author_email      text not null,
  anchor_type       text not null check (anchor_type in
                      ('model','variable','assumption','evidence','causal_link','scenario','proposal')),
  -- Ids are not all uuids (variables, assumptions and links carry short ids
  -- inside model_json), so text. Ids, not names: a rename must not orphan a thread.
  anchor_id         text,
  -- The target's name when written, so a thread still reads once the target
  -- is renamed or deleted.
  anchor_label      text check (anchor_label is null or char_length(anchor_label) <= 200),
  kind              text not null default 'comment' check (kind in ('comment','challenge')),
  body              text not null check (char_length(body) between 1 and 4000),
  -- sd_models.row_version when written, so a thread can say it was written
  -- against an older version of the model. Informational only.
  model_row_version integer,
  status            text not null default 'open' check (status in ('open','resolved')),
  resolved_by       uuid references auth.users(id) on delete set null,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),
  edited_at         timestamptz,

  check (anchor_type = 'model' or anchor_id is not null),
  -- a challenge opens a thread; it is never a reply
  check (kind = 'comment' or parent_id is null)
);

create index if not exists sd_model_comments_model_status_idx on sd_model_comments (model_id, status);
create index if not exists sd_model_comments_anchor_idx       on sd_model_comments (model_id, anchor_type, anchor_id);
create index if not exists sd_model_comments_parent_idx       on sd_model_comments (parent_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- One helper for "what may the caller do on this model", used by the policies
-- and the guard trigger so they cannot drift (same reason as sd_is_collaborator).
-- SECURITY DEFINER for the same recursion reason as ADR-011's addendum.
-- Returns 'owner', 'editor', 'viewer' or null.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function sd_comment_role(p_model_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from sd_models m where m.id = p_model_id and m.user_id = auth.uid()) then 'owner'
    when sd_is_collaborator(p_model_id, 'editor') then 'editor'
    when sd_is_collaborator(p_model_id, 'viewer') then 'viewer'
    else null
  end;
$$;

revoke execute on function sd_comment_role(uuid) from public, anon;
grant  execute on function sd_comment_role(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Guard trigger: the rules RLS cannot express because they depend on which
-- columns changed.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function sd_model_comments_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role   text;
  v_parent sd_model_comments%rowtype;
begin
  v_role := sd_comment_role(new.model_id);

  if tg_op = 'INSERT' then
    -- Identity comes from the session, never from the client.
    new.author_id    := auth.uid();
    new.author_email := coalesce(auth.jwt() ->> 'email', '');
    new.created_at   := now();
    new.edited_at    := null;
    new.status       := 'open';
    new.resolved_by  := null;
    new.resolved_at  := null;

    if new.parent_id is not null then
      select * into v_parent from sd_model_comments where id = new.parent_id;
      if not found or v_parent.model_id <> new.model_id or v_parent.parent_id is not null then
        raise exception 'A reply must point at the first comment of a thread on the same model';
      end if;
      -- A reply talks about whatever its thread is anchored to.
      new.anchor_type  := v_parent.anchor_type;
      new.anchor_id    := v_parent.anchor_id;
      new.anchor_label := v_parent.anchor_label;
    end if;
    return new;
  end if;

  -- UPDATE: nothing structural may change.
  if new.id <> old.id or new.model_id <> old.model_id
     or new.parent_id is distinct from old.parent_id
     or new.author_id <> old.author_id or new.author_email <> old.author_email
     or new.anchor_type <> old.anchor_type
     or new.anchor_id is distinct from old.anchor_id
     or new.anchor_label is distinct from old.anchor_label
     or new.kind <> old.kind
     or new.created_at <> old.created_at
     or new.model_row_version is distinct from old.model_row_version then
    raise exception 'Only the text and the resolved state of a comment can change';
  end if;

  if new.body is distinct from old.body then
    if old.author_id <> auth.uid() then
      raise exception 'Only the author can edit a comment';
    end if;
    new.edited_at := now();
  end if;

  if new.status is distinct from old.status then
    if old.parent_id is not null then
      raise exception 'Only the first comment of a thread can be resolved';
    end if;
    if not (v_role in ('owner','editor') or old.author_id = auth.uid()) then
      raise exception 'Only the owner, an editor or the author can resolve a thread';
    end if;
    if new.status = 'resolved' then
      new.resolved_by := auth.uid();
      new.resolved_at := now();
    else
      new.resolved_by := null;
      new.resolved_at := null;
    end if;
  else
    new.resolved_by := old.resolved_by;
    new.resolved_at := old.resolved_at;
  end if;

  return new;
end;
$$;

revoke execute on function sd_model_comments_guard() from public, anon, authenticated;

drop trigger if exists sd_model_comments_guard on sd_model_comments;
create trigger sd_model_comments_guard
  before insert or update on sd_model_comments
  for each row execute function sd_model_comments_guard();

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- Everyone with access to the model (owner, viewer, editor) reads and writes
-- comments — viewers are the point. Comments are allowed on locked and
-- view-only models: locking protects the model, not the discussion.
-- ─────────────────────────────────────────────────────────────────────────────

alter table sd_model_comments enable row level security;

drop policy if exists "sd_model_comments: read"   on sd_model_comments;
drop policy if exists "sd_model_comments: insert" on sd_model_comments;
drop policy if exists "sd_model_comments: update" on sd_model_comments;
drop policy if exists "sd_model_comments: delete" on sd_model_comments;

create policy "sd_model_comments: read"
  on sd_model_comments for select
  using (sd_comment_role(model_id) is not null);

create policy "sd_model_comments: insert"
  on sd_model_comments for insert
  with check (sd_comment_role(model_id) is not null and author_id = auth.uid());

-- Who may change what is decided by the guard trigger; the policy only says
-- who may touch a row at all: the author, the owner, or an editor — and only
-- while they still have access to the model (a removed collaborator's old
-- comments stay, but they can no longer change them).
create policy "sd_model_comments: update"
  on sd_model_comments for update
  using (sd_comment_role(model_id) is not null
         and (author_id = auth.uid() or sd_comment_role(model_id) in ('owner','editor')))
  with check (sd_comment_role(model_id) is not null
         and (author_id = auth.uid() or sd_comment_role(model_id) in ('owner','editor')));

create policy "sd_model_comments: delete"
  on sd_model_comments for delete
  using (sd_comment_role(model_id) = 'owner'
         or (author_id = auth.uid() and sd_comment_role(model_id) is not null));
