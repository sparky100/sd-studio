-- SD Studio: AI-led model elicitation interview sessions.
-- See docs/decisions/ADR-017-interview-elicitation.md.
-- Never edit prior migration files after the fact — new tables go in a new
-- migration file, matching the existing convention.

-- ─────────────────────────────────────────────────────────────────────────────
-- INTERVIEW SESSIONS
-- A resumable, mutable working session (not a snapshot) — unlike
-- sd_model_versions there is no immutability trigger here: transcript and
-- extracted_state are meant to grow turn by turn. Owner-only in v1, not
-- shared via sd_is_collaborator like sd_models/sd_runs/sd_scenarios/
-- sd_model_versions — a half-finished interview transcript is a different
-- sharing question than a finished model. This table's shape is independent
-- of the evidence/assumption data model (that lives in model_json) — it
-- only ever stores the chat transcript and the interview's own working
-- extraction state.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists sd_interview_sessions (
  id               uuid primary key default gen_random_uuid(),
  model_id         uuid references sd_models(id) on delete cascade not null,
  user_id          uuid references auth.users(id) on delete cascade not null,

  active_strategy  text not null default 'reference_mode_first'
                      check (active_strategy in ('reference_mode_first', 'causal_mapping', 'structural_iceberg')),
  transcript        jsonb not null default '[]',
  extracted_state   jsonb not null default '{}',
  status           text not null default 'active'
                      check (status in ('active', 'paused', 'converged', 'abandoned')),

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

drop trigger if exists sd_interview_sessions_updated_at on sd_interview_sessions;
create trigger sd_interview_sessions_updated_at
  before update on sd_interview_sessions
  for each row execute function sd_set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────────────────────────────────────────

alter table sd_interview_sessions enable row level security;

drop policy if exists "sd_interview_sessions: owner full access" on sd_interview_sessions;

create policy "sd_interview_sessions: owner full access"
  on sd_interview_sessions for all using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- INDEXES
-- ─────────────────────────────────────────────────────────────────────────────

create index if not exists sd_interview_sessions_model_id_idx   on sd_interview_sessions(model_id);
create index if not exists sd_interview_sessions_user_id_idx    on sd_interview_sessions(user_id);
create index if not exists sd_interview_sessions_updated_at_idx on sd_interview_sessions(updated_at desc);
