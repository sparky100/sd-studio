# ADR-017: AI-Led Interview Elicitation and Generic Backing-Link Evidence Model

**Status:** Accepted
**Date:** 2026-07-30

## Context

Building a System Dynamics model from scratch — deciding which stocks and
flows exist, how they're connected, what drives each causal link — is the
hardest part of the tool for a non-expert to do unassisted. An AI-led
"interview" mode, where the LLM asks one grounded question per turn and
accumulates a structural draft the user can promote into the live model, is
a natural complement to Draw/Define/Describe: those three assume the user
already knows the structure they want; Interview is for when they don't yet.

A first version of this shipped with evidence/assumption tracking scoped
narrowly: `evidenceIds`/`assumptionIds` arrays embedded directly on
`causalLinks` and `referenceModes` only — the two element types the
interview actually asks "how do you know?" about. Design review surfaced
two problems with that shape. First, it doesn't generalize: a stock, flow,
variable, or feedback loop can just as legitimately need "here's why we
believe this" attached to it via the canvas Inspector, and a type-specific
embedded-array field would have to be re-invented for each. Second, it
can't express one piece of evidence backing multiple targets without
duplicating the evidence content itself.

That version was reverted (only the interview-system commit — an unrelated
same-PR fix renaming a Describe-mode field to `parameterGuesses` and adding
clarifying-question support stayed in place) and rebuilt on the generic
model below. The `sd_interview_sessions` migration from the reverted
version had never been applied anywhere, so no backfill was needed — this
was a clean redesign, not a live migration.

## Decision

**A single generic `backingLinks` join array, not type-specific embedded id
fields.**
```
evidence:     [{id, type, description, source, strength, dateCaptured, lastVerified}]
assumptions:  [{id, text, contested, confidence}]
backingLinks: [{id, recordType: 'evidence'|'assumption', recordId, targetType, targetId}]
backingLinkSettings: { staleEvidenceMonths: 12 }   // per-model, defaults to 12 if absent
```
`targetType` is one of `stock`, `flow`, `variable` (auxiliaries and
constants share this one target type), `causal_link`, `reference_mode`, or
`feedback_loop`. Evidence/assumption *content* lives once, in
`model.evidence`/`model.assumptions`; a `backingLinks` row is purely a
connector. One evidence record can back several targets via several
`backingLinks` rows without duplicating its content — editing the record
from any Inspector updates it everywhere it's attached, and the Inspector
surfaces "also backs N other elements" so that sharedness is visible rather
than hidden. Detaching the last backing link from a record leaves it as a
persisting orphan, not cascade-deleted — a validator check (W14) flags
orphaned records rather than silently losing them.

**Named `backingLinks`, not `annotations`.** The obvious name for this
generic join concept was "annotations," but `model.annotations` was
already taken — a shipped, documented feature (ADR-008) for freeform
sticky-note nodes on the canvas, unrelated in every respect (shape, intent,
UI surface) to evidence/assumption tracking. Reusing the name would have
made the two features collide in the same array (e.g. `buildGraphFromModel`
would try to render every backing-link row as a sticky note). `backingLinks`
was chosen instead — it also matches vocabulary already used elsewhere in
the codebase (`linkBacking()`, "unbacked" causal links).

**`causalLinks[].delay`/`.confidence` are untouched, direct fields — never
evidence/assumption fields, out of scope for this model entirely.** `delay`
is a structural property of the causal mechanism (how long a change takes
to show up), unrelated to why anyone believes the link exists. `confidence`
here is the model-builder's confidence that the link exists at all, with
that polarity and delay — a different axis from evidence-backing strength,
and deliberately not merged with it.

**Feedback loops get a separate stable id for backing-link targeting,
decoupled from their discovery-order display label.** Loops are computed
live by `detectLoops()` (`src/engine/loops.js`), never stored — the
existing `id`/`label` (`R1`, `B2`) is assigned in DFS discovery order and
can shift if unrelated links are added elsewhere in the model, which would
silently reattach an old backing link to a structurally different loop.
`stableId` is content-derived instead: `linkIds` (the causal-link ids
making up the loop, including synthetic `__pipe__`-prefixed ids for
implicit stock-flow plumbing) sorted and joined. It only changes when the
loop's own membership changes — the correct time for an attached backing
link to go stale rather than silently reattach elsewhere. `id`/`label`
remain exactly as before for display; `stableId` is only for backing-link
targeting.

**Evidence staleness is a per-model configurable threshold, applies to
evidence only.** `dateCaptured` (first recorded) and `lastVerified` (most
recently re-confirmed) are distinct fields; the staleness check (W15) uses
`lastVerified`, falling back to `dateCaptured`, against
`backingLinkSettings.staleEvidenceMonths` (default 12). Assumptions are
exempt — they're governed by their `contested` flag, not a date check,
since "this hasn't been re-verified lately" isn't a meaningful thing to say
about a stated assumption the way it is about a data source.

**Conversational "how do you know?" capture stays scoped to causal links
and reference modes.** Those are the two element types the interview
actually elicits through dialogue; stocks, flows, variables, and feedback
loops are annotatable manually via the canvas Inspector's generic
`BackingSection` once the model is live, never proactively probed
mid-interview. This keeps the interview focused on structure-building
rather than turning into an exhaustive evidence audit of every element.

**Reference modes surface as a badge on their target variable's own canvas
node, not a separate list panel.** Consistent with the existing causal-link
polarity badge's visual language — a small corner badge
(`nodes/ReferenceModeBadge.jsx`) shown on whichever stock/flow/auxiliary/
constant node a reference mode targets, clicking it opens that reference
mode in the Inspector. This keeps reference-mode context spatially anchored
to the variable it describes instead of requiring a separate lookup.

**`EvidenceCoveragePanel` is one audit surface across every target type**,
not a causal-link-only feature. It flattens every backable element (stocks,
flows, variables, causal links, reference modes, feedback loops) into one
list with two independent, combinable filters — target type and backing
status (unbacked / evidenced / assumption-only) — so a question like
"which reference modes are assumption-only" is a two-click filter
combination rather than something requiring a new bespoke view.

**Interview promotion (`remapDraftIds`) is simpler than a type-specific
scheme would be.** Because `backingLinks` is the single connector for every
relationship, promoting a draft into the live model only needs one generic
pass remapping `backingLinks[].recordId`/`.targetId` through the same fresh-id
map used for every other element, rather than special-casing which target
types carry which embedded id-list fields (`l.evidenceIds`, `r.variableId`,
`a.affects`, ...). A `feedback_loop` target's id is content-derived
(`stableId`), not a "draft id" that needs remapping — the interview never
actually produces one of these (conversational capture is scoped to causal
links and reference modes only), but it's passed through unresolved
defensively rather than assumed impossible.

## Consequences

**Good:**
- One generic mechanism covers every element type instead of six
  type-specific ones — adding a seventh annotatable element type later
  needs no new field, just a new `targetType` value.
- Shared evidence is representable without content duplication, and the
  Inspector surfaces sharedness ("also backs N other elements") instead of
  hiding it.
- Orphaned records are visible (W14) instead of silently accumulating or
  being destructively cascade-deleted on detach.
- Loop identity is stable across recomputation as long as the loop's own
  membership doesn't change, fixing a real correctness gap the original
  discovery-order `id`/`label` had for this purpose.
- `remapDraftIds` and the validator's referential-integrity check (W10)
  are both simpler than a type-specific embedded-id-field scheme would
  require.

**Trade-offs:**
- A generic `(targetType, targetId)` pair is less self-documenting at a
  glance than a named field like `evidenceIds` — every reader has to know
  the six valid `targetType` values rather than seeing them enumerated as
  distinct fields. Considered acceptable given the alternative's
  duplication cost.
- Describe mode (`src/llm/prompts.js`) documents `referenceModes`,
  `evidence`, `assumptions`, and `backingLinks` in its schema but doesn't
  ask the LLM to actually populate or reconcile them — a full-model
  edit request is instructed to leave them alone, and `AIDesigner.jsx`'s
  `accept()` deterministically restores them from the pre-edit model if
  the LLM's response omits them. This means Describe mode cannot itself
  create evidence/assumption content or reference modes; that remains an
  Interview/Inspector-only capability, which matches how those features
  were scoped from the start.
- The AI Prompt Pack (`buildPromptPackText()`, also in `src/llm/prompts.js`)
  is a third, deliberate exception to that restriction: it calls
  `buildAIDesignerPrompt` with `allowBackingData: true`, which swaps in
  instructions letting the external LLM populate `evidence` (only where it
  can name a genuine, non-fabricated source) and `assumptions` (freely, no
  source needed) alongside matching `backingLinks`. This is safe precisely
  because the Prompt Pack has no `restorePreservedFields`-style backstop to
  begin with — its output already goes through a human paste-review step
  (Model Library's "Paste model" > Validate > create) rather than being
  silently trusted, so the risk this ADR's Describe-mode restriction guards
  against (unreviewed LLM output landing directly in a live model) doesn't
  apply the same way. In-app Describe mode's restriction is unchanged.
