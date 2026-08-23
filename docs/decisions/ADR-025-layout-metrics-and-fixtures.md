# ADR-025: Layout Quality Metrics, Fixture Corpus, and a Note on the Loop Canvas Layout Ticket Series

**Status:** Accepted
**Date:** August 2026

## Context

A five-ticket series ("Loop Canvas Layout") is underway to make the
Visual Designer canvas read cleanly on large models: docking single-consumer
constants as satellites, replacing generic dagre layout with an SD-aware
layered layout with sub-model lanes, ghost/alias variables for hub
references, and focus/bundling/collapse view tools. Each ticket changes
layout behavior in a way the next one builds on, and several tickets' own
acceptance criteria are phrased as relative claims ("crossings must drop
50% below the Phase 1 number") — without a shared, committed measurement
baseline, there's no way to check any of those claims, and no way to tell
a genuine improvement from a change that just moved the mess around.

This ADR covers Ticket 1 only: **measurement infrastructure, zero layout
behavior change.** It also records two things discovered while building it
that matter to every ticket after this one — see "Findings for later
tickets" below.

## Decision

### `src/ui/visual-designer/layoutMetrics.js` — pure geometry, no model coupling in the math

Same separation `autoLayout.js` already uses between `computeAutoLayout`
(pure) and its model-aware callers (`handleAutoLayout`,
`backfillGraphPositions`): `computeLayoutMetrics({nodes, edges})` is pure
geometry over a plain shape (`{id,x,y,width,height}` nodes, `{source,
target, crossesSubModel}` edges); `buildLayoutMetricsInput(model,
positions)` is the one adapter that knows about `model.stocks`/`flows`/
etc. and `subModelId`. Five metrics, matching the ticket's spec exactly:
edge crossings, total edge length, cross-subModel edge count, node-overlap
count (AABB pairwise intersection), and node/edge counts for context.

**Straight-line simplification, stated explicitly rather than left
implicit:** both edge crossings and total edge length treat every edge as a
straight line between its two endpoint centers, not the actual rendered
bezier curve (`edgeGeometry.js`'s bow/parallel-fan/oppose-pipe adjustments).
Replicating the exact rendered curve here would make this module track
`edgeGeometry.js`'s cosmetic tuning constants instead of the layout
topology the ticket series is actually trying to improve — and a curve's
bow only ever pushes two lines further apart, never closer, so a
straight-line crossing count is a stable, slightly-pessimistic proxy that
won't drift for reasons unrelated to layout quality.

### Dev-only console hook, not a debug panel

No existing dev-only UI convention exists anywhere in this codebase (no
`import.meta.env.DEV`-gated component, no `window.__*` hook) — this
establishes one rather than following a precedent. Given the choice between
a hidden debug panel (new UI chrome, a toggle affordance to design and
hide) and a console function, the console function won every axis that
matters for this ticket's "not user-facing UI" requirement: zero rendered
DOM, trivially stripped from a production bundle (`import.meta.env.DEV` is
Vite's own build-time flag), and already exactly how a developer would want
to interrogate an arbitrary model object pulled from Supabase in devtools
anyway. `VisualDesigner.jsx` installs `window.__loopLayoutMetrics(model?)`
on mount, defaulting to whichever model is currently open, and removes it
on unmount.

### `tests/fixtures/` — a new convention, not an existing one

No fixture directory or shared test-model builder existed before this
(every test file inlined its own ad-hoc model object) — this ADR
establishes `tests/fixtures/*.json` as raw import-shaped `model_json`
documents (`graph.nodes: {}`, `causalLinks` empty or partial — exactly what
`ModelLibrary.jsx`'s file/paste import hands to `createFromJson`), not
pre-laid-out or pre-linked ones. Three sizes:

- **`small-predator-prey.json`** (10 vars) — copied verbatim from
  `src/data/referenceModels.js`'s `ref-predator-prey` template. No
  `subModels`, zero auxiliaries — a useful contrast case.
- **`mid-saas-support.json`** (27 vars) — an **original fixture**, not
  borrowed. No shipped reference-model template lands near "~25 vars" (the
  closest, Population Collapse, is 16); inventing a small, self-consistent
  SD model was lower-risk than distorting an existing curated one to hit a
  size target. 3 `subModels`, and deliberately includes both
  single-consumer constants and one two-consumer constant
  (`support_staff`) so Ticket 2's satellite-vs-full-node distinction has a
  small-scale case to exercise before UK Power.
- **`uk-power.json`** (77 vars — see "Findings" below) — supplied by the
  user, transcribed verbatim and verified (see "Validation" below).

Any consumer of a fixture that wants a complete, laid-out model runs it
through `prepareNewModelJson` (or, for a script that computes its own
layout rather than gap-filling, `normalizeSubModels` +
`backfillCausalLinks` directly — see `capture-layout-baseline.mjs`) — the
same preparation a real import gets. A fixture file is deliberately never
committed already-normalized/backfilled/laid-out, so it keeps testing the
real "just imported" starting state, not a state no import path actually
produces.

### `layout-baseline.md` — one section per phase, regenerated by script

`scripts/capture-layout-baseline.mjs` (`npm run layout-baseline`, same
plain-ESM-Node convention as `scripts/generate-prompt-pack.mjs`) runs
today's unchanged auto-layout (`computeAutoLayout`, the exact node list and
pipe/causal-link edge weighting `handleAutoLayout` uses) against all three
fixtures and writes `layout-baseline.md` at the repo root. The script
replaces only its own `## Phase 0` section on re-run, leaving any later
`## Phase N` section a subsequent ticket's own capture step appends
untouched — so the file accumulates one dated section per ticket rather
than getting clobbered.

### Validation performed on the fixtures

All three run through `validateModel` (zero blocking errors — a handful of
pre-existing "combines incompatible units 'dimensionless' and
'dimensionless'" warnings on UK Power and the SaaS fixture are a validator
quirk unrelated to this work, not something this ADR's scope covers fixing)
and through `buildModel(...).run()` (all three simulate to completion with
plausible-looking output — UK Power's wind/solar capacity grows from 90→156
GW and gas declines from 40→31 GW over 25 years at
`firm_capacity_priority=0.35`, consistent with the model's own stated
tilt toward intermittent build at that setting).

## Findings for later tickets

**The ticket pack's Ticket 4 schema collides with an existing, already-wired
feature.** Ticket 4 proposes adding `graph.ghosts: [{id, masterId,
position:{x,y}}]` as new. That field name **already exists** — ADR-015
(`docs/decisions/ADR-015-ghost-shadow-variables.md`) shipped a ghost/shadow
variable system with `graph.ghosts: [{id, variableId, x, y}]` (flat `x,y`,
field named `variableId` not `masterId`), fully implemented in
`src/ui/visual-designer/ghosts.js` and wired into rendering, edge
rerouting, and ADR-024's collapsed-sub-model container rerouting. It is
**not** a stub — it's a complete, tested feature doing almost exactly what
Ticket 4 describes (a read-only visual alias near a consumer, with edge
rerouting to the nearest instance). Whoever scopes Ticket 4 needs to decide
between reusing/extending the existing `ghosts.js` machinery (near-zero
schema risk, but its instance-resolution logic — built around ADR-024's
collapse rerouting — may not cleanly express "auto-ghost policy" and
"opt-outs" without real design work) versus a deliberately distinct concept
under a different field name (avoids the collision but leaves two ghost
systems in one codebase). This ADR takes no position on which — it only
records that the collision exists and must be resolved *before* Ticket 4
implementation starts, not discovered mid-ticket.

**The ticket pack's UK Power variable count is off.** Tickets 1-4 cite "64
vars, 7 stocks / 10 flows / 23 auxiliaries / 37 constants." The delivered
file's actual counts are 7+10+23+37 = **77**, not 64 (the per-kind
breakdown given is internally correct; only the total was wrong). Baseline
capture and every later ticket's acceptance criteria should use 77 as the
real number.

## Consequences

**Good:**
- Every later ticket has a concrete, reproducible "before" number to diff
  against, computed by the exact production auto-layout code, not a
  hand-wavy visual impression.
- The straight-line-edge simplification means the metrics track topology
  changes (what the tickets actually change), not incidental shifts in
  `edgeGeometry.js`'s bow-curve tuning.
- Zero risk to existing behavior: `layoutMetrics.js` is a new, unimported
  (outside its own dev hook and this ADR's tooling) module: nothing in the
  render or auto-layout path reads it.

**Trade-offs:**
- The straight-line/AABB simplifications mean these numbers are a proxy,
  not a pixel-perfect accounting of what a user actually sees on screen — a
  change that helps the real rendered picture without changing raw
  topology (e.g. a cosmetic-only bow-curve retune) won't show up here, and
  that's intentional (see above), but worth remembering when reading a
  "no change" result.
- Fixture corpus is intentionally small (3 models) — enough for the size
  gradient the ticket series specifies, not a broad statistical sample.
