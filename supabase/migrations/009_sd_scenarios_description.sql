-- Adds an optional description to sd_scenarios, so a saved scenario can
-- carry a short note about what it represents (why it exists, not just its
-- name) — same "what do other apps do" direction as ADR-033's scenario
-- discussion: a named scenario should be a described, comparable artifact,
-- not just a bare diff of overrides.
alter table sd_scenarios add column if not exists description text;
