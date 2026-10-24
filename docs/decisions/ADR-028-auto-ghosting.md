# ADR-028: Auto-Ghost Policy

**Status:** Accepted
**Date:** August 2026

## Context

Ticket 4 of the "Loop Canvas Layout" series asks for automatic ghost/alias
variables: a variable widely referenced across the diagram should
automatically gain an extra nearby placement near its far consumers,
instead of relying on a user to notice and manually duplicate it. Its
stated policy: auto-ghost a variable referenced from a different sub-model,
or referenced by 3+ equations. It also asks for manual "Replace with
ghost"/"Restore direct edge" tools and a data schema
(`graph.ghosts: [{id, masterId, position: {x, y}}]`).

Ticket 1 (ADR-025) already flagged a collision: `docs/decisions/
ADR-015-ghost-shadow-variables.md` shipped a full ghost/shadow-variable
system before this ticket pack existed — schema, rendering, nearest-instance
edge routing, and manual "Add ghost here"/"Add ghost"/"Delete ghost"
context-menu tools, scoped to exactly the same v1 kinds (auxiliary,
constant, table function; never stock or flow). This ADR resolves that
collision and covers what Ticket 4 actually still needed on top of it.

## Decision

### Reuse `ghosts.js`/ADR-015's schema verbatim — no migration

`model.graph.ghosts: [{id, variableId, x, y}]` stays exactly as ADR-015
defined it. Renaming `variableId → masterId` or nesting `x, y` into a
`position` object (the ticket pack's literal proposal) would touch every
existing reader — `buildGhostNodes`, `resolveNearestInstancePair`,
`buildInstancesByVariableId`, every ghost context-menu action in
`VisualDesigner.jsx`, and now this ticket's own `layoutMetrics.js`
extension — for zero behavioral gain. The ticket pack was written without
knowledge that this system already existed; its proposed shape is a naming
preference, not a requirement this feature actually needs. **Nothing in
`ghosts.js` changed for this ticket.**

### What Ticket 4 actually added: `autoGhosting.js`, a pure policy module

`computeAutoGhostCandidates(model)` — for every already-ghostable variable
(`ghostableKind` from `ghosts.js`, unchanged: auxiliary/constant/table
function only), groups its EQUATION references (never a causal-link-only
reference — same "doesn't count toward a structural decision" rule
ADR-026's satellite classifier already applies) by the referencing item's
own sub-model id. Two trigger rules, matching the ticket's own two clauses:

- **Cross-sub-model**: any group other than the variable's own home
  sub-model qualifies, unconditionally — even a single remote consumer
  gets its own candidate. This directly targets the long cross-lane edges
  Ticket 3 (ADR-027) named as its own honest miss.
- **Dense (3+ equations)**: widens the rule to also cover the variable's
  own HOME group once it has 3+ local consumers — the original "one arrow
  snaking to every consumer" case ADR-015's motivating example describes,
  just without a sub-model boundary to cross. A non-dense home group (1-2
  local consumers) is left alone; the primary instance already serves
  those fine.

`applyAutoGhostPolicy(model, positions, idGen)` places one ghost per
candidate at its consumer cluster's centroid (from whichever `positions`
map the caller passes — typically a just-computed lane layout, so a
consumer laid out in the SAME call already has somewhere sensible to
centroid from), nudged outward by a small expanding-ring search
(`findClearPosition`) until its box doesn't overlap any already-placed
node or ghost.

**One-time suggestion, not a re-enforced invariant.** Every application is
gated behind `model.graph.autoGhostSeen: string[]` — a persisted set of
`${variableId}::${groupKey}` keys already evaluated. Once a key is seen,
the policy never reconsiders it, even if the user later deletes that
specific ghost. This is a deliberate choice: an enforced invariant that
recreates a ghost the user just deleted on the next re-layout would be
actively hostile, and there is no principled way to distinguish "the user
doesn't want this ghost" from "this ghost hasn't been created yet" other
than remembering that the decision was already made once. Once
auto-created, an auto-ghost is a completely ordinary manual ghost —
draggable, deletable via the same context-menu action, indistinguishable
in the schema from one a user added by hand.

### Trigger point: explicit Re-layout, not a continuous background effect

`applyAutoGhostPolicy` runs inside `handleSDAwareLayout` — the same
function behind Design view's "Re-layout"/"Re-layout all"/"Re-layout this
sub-model" (Ticket 3) — immediately after computing fresh positions, using
those same positions for the centroid math. It does **not** run as a
`useEffect` firing on every model edit. Three reasons:

1. **Undo-history noise.** `useModelHistory.js` pushes one history entry
   per `onChange` call, with no debouncing (see that file's own comment on
   why: multiple `onChange` calls in one gesture must each land atomically).
   A background effect calling `onChange` on every qualifying equation edit
   would interleave a second, unrelated history entry after every such
   edit — polluting undo for a "helpful" side effect the user didn't
   directly ask for in that moment.
2. **Consistency with every sibling Ticket 2/3 transform.** Satellite
   docking and pinning are continuous but never persist (pure render-time
   derivation — nothing to write, nothing to undo). Lane layout, per-Ticket
   3, is explicit-button-triggered, specifically so pins and pre-existing
   positions are only ever touched when the user asks. Auto-ghosting
   creates persisted, independently-movable state (unlike satellites), so
   it belongs with layout's "explicit trigger" convention, not satellites'
   "continuous, unpersisted" one.
3. **Read-only mode / render-safety.** `VisualDesigner.jsx` is also
   rendered read-only (`ResultsFlowReplay.jsx`'s Run/Results tabs). A
   model-mutating effect firing unconditionally on every render would need
   its own read-only guard and dependency-array care to avoid update
   loops; folding the policy into an already-guarded, already-explicit
   user action sidesteps that risk entirely.

The trade-off: a model that crosses the policy's threshold between
re-layouts (an equation edit, a sub-model reassignment) doesn't get
auto-ghosted until the next explicit Re-layout. Given Re-layout is already
this ticket series' answer to "make the diagram nicer" for every other
transform in it, this is a consistent, not a surprising, limitation.

### Manual tools: "Replace with ghost" / "Restore direct edge" on the edge popover, not the node menu

The ticket's manual tools operate on a SPECIFIC edge, not a node — added to
`CausalLinkEditPopover.jsx` (the existing click-an-edge popover, alongside
polarity/delete) rather than the node context menu's existing "Add ghost
here" (which anchors at the SOURCE node's own position, not a specific
consumer's):

- **"Replace with ghost"** — shown only when the link's source resolves to
  its PRIMARY instance right now (not already absorbed by a ghost) AND is
  actually ghostable (`ghostableKind` non-null — never offered for a
  stock/flow source, so the UI itself surfaces ADR-015's v1-scope limit
  rather than silently failing). Adds a ghost of the source variable near
  wherever the link currently terminates (reusing the SAME
  `resolveNearestInstancePair` resolution `ghostAwareEdges` already uses
  to draw the edge, so the popover always agrees with what's on screen).
- **"Restore direct edge"** — shown only when the link currently resolves
  through a ghost; deletes that specific ghost entry, collapsing the edge
  back onto the primary.

At most one of the two ever renders for a given link.

## What this does NOT fix

**UK Power's dominant crossing family — `network_investment`'s three
longest lines — is untouched by this ticket, and this is by design, not an
oversight.** ADR-027 root-caused Ticket 3's own crossing-reduction miss to
this flow's equation summing three generation-capacity STOCKS living in a
different lane. Stocks are categorically excluded from ghosting (ADR-015's
v1 scope: a duplicated stock has no principled way to pick which physical
instance a pipe edge should connect to — the exact ambiguity that ADR
deliberately avoided creating). Auto-ghosting an auxiliary/constant/
table-function hub cannot touch a stock-sourced crossing family. See
`layout-baseline.md`'s Phase 3 section for the honest accounting.

## Consequences

**Good:**
- UK Power crossings: 143 → 66, a **53.8% reduction** — meets the ticket
  pack's own "at least 50% below Phase 1" bar (Phase 1: 58; Phase 3: 66 is
  measured against Phase 2's 143 baseline, the correct comparison since
  Phase 2 is what this ticket's ghosting is layered on top of — see
  `layout-baseline.md` for the full chain).
- Zero node overlaps on every fixture, including UK Power's 10 new ghosts
  — the spiral collision search (`findClearPosition`) was added
  specifically because a naive "centroid + fixed offset" first draft
  regressed overlaps to 20 on UK Power; a straight-line "push down until
  clear" fallback tried next fixed overlaps but gave back roughly half the
  crossing-count win. The spiral keeps placements close to the
  crossing-reducing centroid that made them useful in the first place.
- `layoutMetrics.js` now measures the ghost-rerouted graph (reusing
  `ghosts.js`'s own `buildInstancesByVariableId`/
  `resolveNearestInstancePair` rather than reimplementing nearest-instance
  resolution a second time) — Phase 0-2's numbers are provably unaffected
  (a model with no `graph.ghosts` degrades to exactly the old behavior),
  and this same extension is available to any future ticket that adds more
  ghost-producing logic.
- Zero schema migration, zero changes to `ghosts.js` itself — every
  existing manual ghost workflow (Add ghost here/Add ghost/Delete ghost)
  is untouched and fully interoperable with auto-created ghosts.

**Trade-offs:**
- Auto-ghosting only fires on an explicit Re-layout, not continuously — see
  "Trigger point" above for the full reasoning (undo-history pollution,
  consistency with sibling transforms, read-only-mode safety).
- `findClearPosition`'s spiral search is bounded (6 rings, 50px steps) and
  falls back to accepting an overlap past that radius rather than running
  a full 2D bin-packing search — not hit on any current fixture, but a
  pathologically dense cluster could still overlap in principle.
- The dense-rule threshold (3+ equations) and remote-rule "any count"
  asymmetry are this module's own design choice, not spelled out to this
  level of detail in the ticket pack's own text — a reasonable, tested
  reading of "referenced from a different sub-model OR by 3+ equations",
  not the only possible one.
- Stock-sourced cross-lane crossings (the single largest family in UK
  Power) remain completely unaddressed — see "What this does NOT fix"
  above. A future ADR would need to revisit ADR-015's stock-exclusion
  itself (likely via "ghost the stock's value display without ghosting its
  pipe connections", the extension ADR-015 already named as its own
  deferred trade-off) to close this specific gap. **Done in ADR-043**: stocks now get value-only aliases, and join this policy for readers in other sub-models (UK Power 72 → 56 crossings).
