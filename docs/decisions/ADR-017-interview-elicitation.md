# ADR-017: AI-led interview elicitation system

**Status:** Accepted
**Date:** 2026-07-29

## Context

Describe mode (`AIDesigner.jsx` + `buildAIDesignerPrompt`) is a single
one-shot technique: describe what you want, get a full model back, accept
or reject. It has no notion of *why* a causal link or reference-mode trend
is believed to be true — no evidence, no assumptions, no provenance.

This ADR adds a different, larger capability: a structured elicitation
**interview** that walks a domain expert through building a model via one
of several named SD facilitation techniques (reference-mode-first,
GMB-style causal mapping, iceberg/structural), captures evidence and
assumptions behind each asserted causal link and reference mode, and makes
that provenance visible on the canvas. It is additive to Describe mode, not
a replacement, and persists as a resumable session.

## Decision

**Live model schema gets four new optional top-level arrays** (`evidence`,
`assumptions`, `referenceModes`, `openQuestions`) and four new optional
fields on `causalLinks` entries (`delay`, `confidence`, `evidenceIds`,
`assumptionIds`). All additive — `validateModel` destructures every new
array with a `[]` default, so a model that predates this feature validates
identically to before.

**`feedback_loops` is not persisted.** It's fully derivable from
`causalLinks` via `detectLoops()` (`src/engine/loops.js`), already
live-recomputed via `useMemo` in `VisualDesigner.jsx`. Storing a snapshot
would drift the moment a link changes. `detectLoops` is extended to also
return `linkIds` per loop (previously only `nodeIds`), which the new
validation checks and canvas highlighting both need.

**The proposal's `variables` (type: exogenous|auxiliary) live only in an
interview session's draft state, never on the live model schema.** They're
pre-formalization candidates; on promotion, an `auxiliary`-typed variable
becomes a real `auxiliaries` entry once it has an equation, and an
`exogenous` one becomes a `constants` entry. A third, overlapping
"variables" concept alongside existing `auxiliaries`/`constants` would be a
lasting ambiguity in the live schema for no benefit once an interview ends.

**Interview sessions (`sd_interview_sessions`) are owner-only** — not
shared with model collaborators via `sd_is_collaborator`, unlike every
other model-scoped table. A half-finished interview transcript is a
different sharing question than a finished model; defaulting private is
the safer call. Extending this later (via the same
`sd_is_collaborator(model_id, role)` function used elsewhere) is a small,
additive follow-up if wanted.

**No merge-patch persistence pattern.** Every JSONB write in this codebase
today is a full-column overwrite (`updateModel`, `updateScenario`,
`setPlatformConfig`). Rather than introduce a Postgres-side merge RPC (with
its own EXECUTE-grant hardening burden, per the lesson in `004`/`005`),
each interview turn does a plain client-side append-then-overwrite:
`updateInterviewSession(id, { transcript, extracted_state })`, identical in
shape to `updateModel`. Accepted trade-off: a read-then-write race if a
session were ever edited from two tabs concurrently — acceptable since
sessions are single-user, owner-only in v1.

**The strategy interface collapses `next_question` + `ingest_response`
into one LLM call per turn.** Every existing LLM feature in this codebase
(`buildAIDesignerPrompt`) is one prompt in, one structured JSON response
out. Two separate round trips per turn would double latency/cost for no
behavioral benefit. `is_converged` and `extract_model` stay as pure JS
functions operating on accumulated session state — no LLM call for either.

**Loop detection extends the existing `loops.js`** (DFS-per-node-restart
with node-membership dedup) rather than a from-scratch rigorous
cycle-enumeration rewrite (e.g. Johnson's algorithm). It's already shipped
and tested (`tests/engine/loops.test.js`); a completeness rewrite is a
separate, independently-risky project outside this feature's scope. Known
limitation carried forward: two parallel edges between the same node pair
collapse to one edge under the dedup, since dedup keys on node membership,
not edge identity — a link that's the "duplicate" side of such a pair
won't be counted toward loop-membership checks.

## Consequences

**Good:**
- Zero migration required for existing models — every new array/field
  defaults to empty/absent, and every existing `causalLinks` creation site
  already spreads (`{...l}`) rather than reconstructing objects, so adding
  fields required no changes to those call sites.
- `detectLoops` stays the single source of truth for loop membership —
  validation, canvas highlighting, and the AI-insights/report features that
  already consume it all agree by construction.
- No new persistence primitive to reason about beyond what already exists
  in `src/db/models.js` — `sd_interview_sessions` CRUD is a thin wrapper in
  the same style as every other table there.

**Trade-offs:**
- Interview sessions can't currently be handed off to a collaborator
  mid-interview; only the owner can resume one. Revisit if that turns out
  to matter in practice.
- The dedup-by-node-membership limitation in `loops.js` means a rare
  parallel-edge topology can undercount a link's loop membership for the
  new W12/W13 validation checks — same limitation that already existed for
  loop display before this feature, not a new gap introduced by it.
