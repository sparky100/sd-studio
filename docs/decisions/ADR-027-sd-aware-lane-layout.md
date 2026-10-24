# ADR-027: SD-Aware Layered Layout with Sub-Model Lanes

**Status:** Accepted
**Date:** August 2026

## Context

Ticket 3 of the "Loop Canvas Layout" series replaces generic whole-model
dagre (ADR-008) with a layout that knows two things dagre doesn't: that
stock→flow→stock chains are the backbone SD practitioners read first, and
that sub-model membership (ADR-024) should group the canvas into visually
distinct lanes, not just tint nodes. The ticket specifies a three-stage
algorithm: spine extraction, Sugiyama-style auxiliary layering, and lane
arrangement by a permutation search minimizing cross-lane edge length.

## Decision

### Reuse dagre for spines, hand-roll layering for auxiliaries — not one dagre call for everything

Each lane's stock/flow "spine" (a connected component of the lane's own
pipe graph — `findStockFlowComponents`, union-find over `sourceStockId`/
`destStockId`) is laid out via `computeAutoLayout` (dagre, `rankdir: 'LR'`)
scoped to just that component. Multiple disjoint components within one
lane (e.g. UK Power's `sm_gen` has three: wind/solar, nuclear, and gas are
three separate build/retire cycles with no pipe connecting them) are
detected explicitly and stacked vertically (`stackSpinesVertically`) —
dagre's own ordering pass has no strong guarantee of keeping disconnected
subgraphs visually separated, so this is done by this module, not left to
dagre's default behavior.

Auxiliaries and full-node constants (ADR-026 satellites are excluded
entirely — see below) are placed by a **hand-rolled** longest-path rank
(Kahn's algorithm, `computeRanks`) plus barycenter-ordered X positioning
(`layoutAuxiliariesAndConstants`), rather than folded into the same dagre
call as the spine. Reasoning: feeding spine + auxiliaries to one dagre
call would let dagre reflow the spine's own positions to optimize its
combined ranking — undoing stage 1's fixed backbone. Keeping the two
stages decoupled (spine fixed, auxiliaries computed relative to it) is
what makes "read the spine first" actually hold on screen.

**Full-node constants ("the outer edge of the lane, near their
consumers")** use the exact same rank+barycenter mechanism, pinned to one
rank beyond the highest auxiliary rank in that lane — the barycenter keeps
them X-aligned near whatever they feed; only their Y (rank) is forced
outermost.

**Multi-pass refinement.** A single bottom-up rank sweep only lets a node
see LOWER-rank neighbors already placed — a real Sugiyama implementation
runs several sweeps, alternating direction, refining each rank's ordering
using every neighbor's position from the previous sweep (including
higher-rank ones, invisible on the first pass). `REFINEMENT_PASSES = 3`
extra alternating sweeps do this here (`layoutAuxiliariesAndConstants`'s
`sweep` helper) — a single pass alone left far more avoidable within-lane
crossings than the ticket's own "reduce crossings" framing implied it
should.

### Lane arrangement: brute-force minimum linear arrangement, not hardcoded adjacency

`computeLaneOrder` brute-forces lane permutations (≤8 lanes; the ticket's
own stated range is 4-6, so this ceiling is comfortable headroom, not a
tight fit) minimizing `Σ weight(pair) × |index_i − index_j|` — the
standard minimum-linear-arrangement substitute for "minimize total
cross-lane edge length" when actual pixel lengths aren't knowable until an
order (and therefore each lane's offset) is already chosen. Verified
against UK Power, not just claimed: `sm_cost`↔`sm_gen` carries the
heaviest cross-lane weight of any pair (10, driven by
`network_investment`'s equation referencing all three generation-capacity
stocks), and the search does place Generation and Costs adjacent — a
genuine discovery, not a hardcoded rule, confirmed as a regression test
(`tests/fixtures/uk-power.json` via `laneLayout.test.js`'s own
`computeLaneOrder` coverage plus a direct fixture check during
development).

The ungrouped (`null` subModelId) bucket, when present, is always placed
last and excluded from the permutation search entirely — there's no real
sub-model registry entry for it to visually reorder (`buildSubModelContainers`
only ever draws a container for a real `model.subModels` entry, so this
bucket renders with no lane chrome, which is correct: it isn't a lane).

### Pinned nodes and satellite constants: same hard-exclude treatment as ADR-026

Both are excluded from every stage of this module — connectivity/spine
detection still sees them (a pinned stock is still part of its spine's
union-find graph), but no stage ever computes a NEW position for one. The
returned positions map simply omits their ids, and the existing
`{...existing, ...positions}` merge-back in `VisualDesigner.jsx` preserves
whatever they already had — this module never needs to reconcile a pinned
node's absolute position, matching ADR-026's own "hard exclude, not a
constraint" precedent and its documented consequence (dagre/this module
both lack a fixed-node concept, so an unpinned neighbor loses that pull
rather than visually flowing around a pinned one).

### `handleFlatAutoLayout` survives, scoped down

The pre-Ticket-3 `handleAutoLayout` function is renamed
`handleFlatAutoLayout` and kept as the engine behind ONLY the
Amounts+Flows view's own scoped relayout — that view deliberately strips
the canvas to stock/flow alone and has never been sub-model-aware; lanes
would add nothing there. `handleSDAwareLayout` (this ticket) is the new
default behind Design view's "Re-layout"/"Re-layout all", plus a new
per-sub-model "Re-layout this sub-model" (a sub-model container's own
context menu item) that recomputes just one lane, anchored at its
existing on-canvas position (`onlySubModelId` — the target lane's
existing bounding box, from `model.graph.nodes`, becomes the translation
anchor for its freshly-computed local layout) rather than relocating it
into the whole-model lane order.

### Cross-lane edges render dimmed, not eliminated

`edgeCrossesLane` (`laneLayout.js`, exported as a pure predicate — see
"Findings" below for why it's pure rather than inline) flags a causal
link whose two ends carry different, non-null `subModelId`s.
`CausalLinkEdge.jsx` renders such a link at `strokeOpacity: 0.45`
(composing with, not fighting, the existing `unbacked` dasharray channel)
so a lane's own local structure visually separates from a long-range
reference at a glance — unconditional, not gated behind the causal-links
visibility toggle. The link itself is untouched in `model.causalLinks`;
this is render-only, same as every other declutter transform in this
series.

## Findings

**Two real implementation bugs, caught by this ticket's own fixture
validation before landing, not left for a user to discover:**

1. **Field-name mismatch silently dropped every spine→auxiliary rank
   edge.** `model.causalLinks` entries are `{fromId, toId}`; the edges fed
   into `computeRanks`/`layoutAuxiliariesAndConstants` were built directly
   from `model.causalLinks` but read as `{source, target}` everywhere
   downstream (the shape `computeAutoLayout`'s own edge input uses). Every
   edge whose source was a stock or flow (i.e. most auxiliaries' actual
   rank-determining predecessor) was silently skipped, defaulting every
   affected auxiliary to rank 0 — landing exactly on the spine's own row.
   Fixed by remapping `intraLaneCausalEdges` to `{source, target}`
   immediately after filtering. A second, related gap: an auxiliary whose
   ONLY predecessor was a docked satellite constant (invisible to this
   module's rank graph — see above) also defaulted to rank 0 for the same
   reason; fixed by clamping every ranked (aux/const) id to a minimum rank
   of 1, reserving rank 0 exclusively for actual spine members.
2. **A flat 40px sibling gap didn't scale with actual node size.**
   Same-rank auxiliaries (84px circles) spaced only 40px apart
   center-to-center visibly overlapped. Fixed by sizing the
   overlap-resolution sweep from each pair's own half-widths
   (`nodeSize(...).width / 2`) plus a smaller fixed padding, the same
   "size-aware minimum gap" approach `dockedPosition` (`satellites.js`,
   ADR-026) already used.

Both were caught specifically because `layoutMetrics.js`'s node-overlap
and edge-crossing counts (ADR-025) went the WRONG direction during
development — the whole point of building that measurement infrastructure
in Ticket 1 before touching layout behavior. Overlaps are 0 on every
fixture in the landed version; see `layout-baseline.md`'s Phase 2 section.

**A separate, unrelated bug found in Ticket 1's own `mid-saas-support.json`
fixture:** every one of its 12 constants was missing `subModelId` entirely
(stocks/flows/auxiliaries all had it correctly; constants were an
oversight when the fixture was authored). This under-counted
`crossSubModelEdgeCount` in Phases 0-1 for that fixture and put every
constant in the `null`/ungrouped bucket for Phase 2's lane layout,
producing a nonsensical result (a 14th "lane" for one stray constant) that
surfaced the bug immediately. Fixed directly in the fixture file; Phase
0/1's own numbers for `mid-saas-support` shifted slightly as a result (a
correction, not new layout behavior — see `layout-baseline.md`'s Phase 0/1
sections, regenerated after the fix).

**The 50% crossing-reduction target is not met on the UK Power fixture,
and this is reported honestly rather than tuned away or hidden.** Phase 2
UK Power crossings: 143, versus Phase 1's 58 (an INCREASE, not the
targeted ≥50% decrease). Root-caused by isolating which specific edges
account for the most crossings (not guessed): the large majority involve
a genuinely cross-lane dependency — `network_investment`'s equation sums
three stocks living in a different lane (Generation) than it does
(Costs), producing three long lines that cross straight through
Generation's own dense internal content no matter how lanes are ordered
or how clean Generation's own internal layout is. **This is precisely the
problem class the ticket pack's own Ticket 4 (ghost/alias variables) is
scoped to solve** — that ticket's problem statement names exactly this
("these produce long cross-lane edges that no layout can fix"). Lane
organization, clean spines, zero node overlaps, and correctly-discovered
lane adjacency are all genuine, measured wins from this ticket; eliminating
cross-lane crossings specifically was never going to be a Ticket-3-alone
win once the fixture's real dependency structure was accounted for. The
small fixture (predator-prey, no sub-models) holds at 0 crossings — no
regression, satisfying that half of the ticket's acceptance criteria
cleanly.

**No end-to-end rendered-edge test exists for cross-lane dimming or
satellite-edge suppression, and this is by design, not an oversight.**
Confirmed during this ticket: no edge (pipe or causal link) ever renders
as a `.react-flow__edge` DOM node under this repo's jsdom test setup —
`ResizeObserver` never fires (jsdom has no real layout engine to trigger
it), so React Flow's internal node registration never completes, and both
`CausalLinkEdge.jsx` and `PipeFlowEdge.jsx` early-return `null` on
`!sourceNode || !targetNode`. No pre-existing test in this codebase
asserts an edge's PRESENCE, only its absence (e.g.
`VisualDesignerReadOnly.test.jsx`'s `.react-flow__edge-causalLink` count
check) — a pattern that trivially passes regardless of whether the
underlying logic is correct. Both `edgeCrossesLane` (this ticket) and
`isDockedSatelliteEdge` (extracted from ADR-026's inline filter during
this same investigation) are pulled out as pure, directly-testable
predicates specifically so the actual decision has a verification path
that doesn't depend on DOM edge rendering; a pre-existing Ticket 2 test
that asserted `.react-flow__edge` count === 0 (true regardless of
correctness) was corrected to note this rather than left as false
confidence.

## Consequences

**Good:**
- UK Power: 4 lanes render as visible containers (reusing ADR-024's
  existing sub-model container system unchanged — this ticket needed zero
  new rendering chrome, only a new position-computation function feeding
  the same auto-fit machinery), every stock-flow chain reads as a clean
  left-right spine, zero node overlaps (down from a mid-development
  regression, caught and fixed), Generation-Costs adjacency discovered by
  search.
- Per-sub-model re-layout and the renamed/refactored `handleFlatAutoLayout`
  give Amounts+Flows view and per-lane tidying their own correctly-scoped
  entry points instead of one overloaded function.
- Two real algorithm bugs and one real fixture-authoring bug were caught
  by the measurement infrastructure Ticket 1 built specifically for this
  purpose, before any of them shipped.

**Trade-offs:**
- The 50%-crossing-reduction acceptance criterion is not met on UK Power,
  for a structural reason (genuine cross-lane hub dependencies) rather
  than an implementation gap — Ticket 4 is the actual mechanism the ticket
  pack itself designates for this. Anyone reading only the pass/fail
  criterion without this ADR would draw the wrong conclusion about why.
- The Sugiyama-style auxiliary layering is a genuinely custom, hand-rolled
  implementation (rank via Kahn's algorithm, barycenter via a handful of
  refinement sweeps) rather than a battle-tested library — more surface
  area for subtle bugs than reusing dagre would have been, accepted
  because dagre's own single-pass whole-graph ranking can't keep a fixed
  spine decoupled from auxiliary placement (see "Reuse dagre for spines"
  above).
- No true edge-crossing-DOM verification exists in this test suite at all
  (a pre-existing jsdom/React-Flow limitation, not introduced by this
  ticket) — every rendering decision this ticket makes is verified at the
  pure-predicate level, one step removed from what a user actually sees.

## Amendment (October 2026): lane ordering beyond 8 lanes

**Problem.** `computeLaneOrder` kept the input lane order for any model with
more than `MAX_PERMUTE_LANES` (8) sub-models. AI-built models now reach 10
or more sub-models, which is exactly where a good order matters most, so
the search switched itself off where it would help most.

**Decision.** The brute force stays at 8 lanes or fewer, so every result in
that range is unchanged (9! is already 363k orders and 12! is 479M, so the
ceiling is not raised). Beyond it, `heuristicLaneOrder` runs a
deterministic local search on the same cost: it tries every pairwise swap,
segment reversal and single-lane move, keeps any change that strictly
lowers the cost, and repeats until a pass finds nothing. It starts from
both the input order and a greedy seed (the most-connected lane first,
then each next lane added at the cheaper end) and keeps the cheaper
result, with the input order winning a tie. A model with no cross-lane
weight therefore keeps its input order, as before.

**Evidence.**
- On 300 seeded random graphs of 4-8 lanes, the heuristic found the
  brute-force optimum every time. A test covers 25 of them.
- It is never worse than the input order, deterministic, and takes about
  15ms on 30 lanes.
- New fixture `twelve-sector-city` (12 sub-models in scrambled order):
  lane-order cost 91 to 29, edge crossings 400 to 103, total edge length
  68,712px to 38,949px. See `layout-baseline.md` Phase 5.
- Every fixture at 8 lanes or fewer (UK Power included, still 72
  crossings) is unchanged.

**Trade-off.** Beyond 8 lanes the result is a local optimum, not a proven
global one. The cost is still the minimum-linear-arrangement proxy, not
the real pixel crossings.
