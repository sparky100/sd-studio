# ADR-018: Leverage Points and System Archetypes

**Status:** Accepted
**Date:** 2026-07-30

## Context

The Interview tab and canvas already draw on System Dynamics/Donella
Meadows lineage — reference modes (behavior-over-time trends), reinforcing/
balancing feedback loop detection, the iceberg elicitation technique
(events → patterns → structure → mental models) — but stop short of her
two most distinctive, actionable contributions:

- **Leverage points** ("Leverage Points: Places to Intervene in a
  System") — a ranked hierarchy of where to intervene, from weak (tweaking
  a number) to strong (goals, paradigms). Nothing in the app today nudges
  a user toward noticing *where* they're pulling levers — a model built
  entirely from constant-tuning looks structurally fine (the validator has
  no opinion on this) while being leverage-poor.
- **System archetypes** (from Meadows/Peter Senge — Shifting the Burden,
  Limits to Growth, Tragedy of the Commons, Success to the Successful,
  Escalation) — recurring loop-structure patterns, each with known failure
  modes. `detectLoops()` already computes reinforcing/balancing loops and
  their membership; nothing surfaces when two loops' *relationship* to
  each other matches one of these known shapes.

## Decision

Both features are advisory/reflective, never blocking — same posture as
`validateModel`'s warnings and `EvidenceCoveragePanel`: hints the user
judges, not diagnoses the app asserts.

### Scope down honestly, don't force-fit what isn't representable

Meadows' twelve leverage points aren't all representable in SD Studio's
schema — "rules of the system," "power to self-organize," "mindset or
paradigm," and "power to transcend paradigms" have no structural analog
here. `src/engine/leveragePoints.js`'s `classifyModelLevers()` condenses
to five tiers the model *can* actually show evidence of (weakest to
strongest):

1. **Numbers & parameters** — every constant.
2. **Delays** — causal links with a short/long delay set.
3. **Feedback loop strength** — reinforcing/balancing loop counts, plus
   the same high-centrality-unbacked-link signal `validateModel`'s W12
   already computes (a causal link in 2+ loops with no evidence/assumption
   backing it — its "strength" is effectively unexamined).
4. **Information flows** — how much of the model's backable structure
   (causal links, reference modes) is evidenced vs. assumed vs. unbacked,
   reusing `EvidenceCoveragePanel`'s backing-status logic.
5. **Goals** — presence/absence of `model.goals` entries.

The four points genuinely absent from the schema are listed explicitly
(`NOT_COVERED`) in both the engine module and the UI panel, rather than
silently omitted — same "deliberately minimal MVP, say what's out of
scope" spirit as ADR-004 (subscripts) and ADR-007 (sectors).

Two concrete nudges surface when the signal is unambiguous: zero goals
defined, or a model that's only constants with no stocks/flows yet (every
available lever is a raw number). Everything else is shown as tier tallies
for the user to read, not further editorialized.

### Archetype detection is topology-only, hedged, never a diagnosis

Distinguishing "quick fix" from "fundamental fix" in Shifting the Burden,
or genuine competition from adversarial escalation, needs domain judgment
this tool has no access to. `src/engine/archetypes.js`'s
`detectArchetypeHints()` only uses two signals already available from
`detectLoops()`: loop type (R/B) and which variables two loops share.
Every hint names the archetype(s) the shape *could* be and poses a
question to check — never an assertion:

- Two **balancing** loops sharing a variable → *Shifting the Burden*
  candidate.
- One **reinforcing** + one **balancing** loop sharing a variable →
  *Fixes that Fail* / *Limits to Growth* candidate (direction-dependent,
  both named since topology alone can't distinguish them).
- Two **reinforcing** loops sharing a variable → *Success to the
  Successful* / *Escalation* candidate (same reasoning).
- **Three or more reinforcing loops** all touching the same variable →
  *Tragedy of the Commons* candidate — computed as its own group pattern
  (not three separate pairwise hints for the same three loops, which
  would just be noise restating one structural fact three times).

## Consequences

**Good:**
- Both are pure, tested engine functions (`leveragePoints.js`,
  `archetypes.js`) reusing existing detection (`detectLoops`,
  `backingLinks` coverage, the W12 centrality signal) rather than
  recomputing anything — consistent with the engine/UI/db separation
  CLAUDE.md establishes.
- Genuinely novel for a lightweight modelling tool — archetype
  pattern-matching over loop structure isn't something typical
  SD software surfaces automatically.
- Explicit about what isn't covered, rather than a leverage-point or
  archetype feature that implicitly claims more insight than the topology
  actually supports.

**Trade-offs:**
- Archetype hints are topology-only and will both miss real archetypes
  (ones that don't happen to manifest as simple pairwise/group loop
  overlap) and occasionally flag structurally-similar-but-conceptually-
  unrelated loop pairs. The hedged, question-form phrasing is the
  mitigation, not a claim of precision.
- The leverage-point interview nudge (`leveragePointNudgeInstructions()`
  in `sharedInstructions.js`) is a soft conversational prompt only — goals
  aren't part of `ExtractedState`/`extractedDelta` at all, so whatever the
  user says in response just informs the conversation naturally rather
  than landing in a structured field. Adding a real `goals` capture
  pipeline to the interview (schema, `remapDraftIds`, promotion summary)
  is a larger follow-up, not attempted here.
- Both new floating panels (`LeveragePointsPanel.jsx`, the `LoopsPanel.jsx`
  "Patterns" section) add to an already-stacking set of canvas overlays;
  positioning uses the same rough-estimate offset math the existing panels
  already tolerate, not measured layout.
