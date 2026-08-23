# ADR-029: Cross-Lane Edge Bundling (and Ticket 5's Other Two Features)

**Status:** Accepted
**Date:** August 2026

## Context

Ticket 5 of the "Loop Canvas Layout" series asks for three things: focus
mode, edge bundling, and optional sub-model collapse. Per this ticket
pack's own rule, its CONTEXT step was re-run against the codebase as it
stood after Ticket 4 before any implementation began.

## Decision

### Focus mode and sub-model collapse: already shipped, nothing to build

Both already exist in full, predating this ticket pack entirely:

- **Focus mode** — a node's right-click "Focus" (`VisualDesigner.jsx`)
  dims every node/edge except it and its direct neighbors
  (`focusNodeId`/`focusNeighbors`), with a "Clear focus" button,
  Escape/pane-click to exit, and an external trigger point
  (`ExecutePanel`'s error-banner "Go to <kind>…" jumps straight into focus
  mode on the offending variable). A separate, coarser mechanism —
  `SectorFilterPanel`/`activeSectorId` (ADR-007) — already covers
  "dim everything but this whole sub-model."
- **Optional sub-model collapse** — ADR-024's `toggleSubModelCollapsed`,
  persisted in `graph.subModelLayout[id].collapsed`, a fixed-size
  fold-to-a-box render, member hiding, ghost/edge rerouting to the
  container (`buildCollapsedContainerMap`, reused unchanged by Ticket 4's
  own auto-ghost policy), and a keyboard shortcut (Ctrl+Home/End).

Neither needed a single line changed for this ticket. This mirrors what
Ticket 4 found for its own schema (ADR-028): parts of this ticket pack
were written without full knowledge of what the codebase already had.

### Edge bundling: the one genuine gap — `edgeBundling.js`

`edgeGeometry.js`'s own pre-existing comment named this exact gap:
*"Full obstacle-avoidance routing (bundling, routing around other nodes)
is a much larger effort and out of scope here."* Every edge, including
Ticket 3's cross-lane ones, computed its own fully independent bow with no
awareness of any other edge — several cross-lane links between the same
two lanes drew as several unrelated long curves rather than one visual
corridor.

**Scope: only cross-lane causal links that share a lane pair with at
least one other link.** `edgeCrossesLane` (Ticket 3, `laneLayout.js`)
already identifies the candidate set; a same-lane edge's existing
per-node-pair bow (`getFloatingCurvedPath`, unchanged) is untouched, and a
lone cross-lane edge with no partner sharing its exact `(sourceLane,
targetLane)` pair falls back to ordinary routing too — there's nothing to
bundle it with.

**Algorithm** (`edgeBundling.js`, pure geometry, no React/DOM dependency —
same convention as `edgeGeometry.js`/`laneLayout.js`):

1. `groupBundlableEdges` — groups cross-lane edges by their UNORDERED
   `(sourceSubModelId, targetSubModelId)` pair, pruning any pair with
   fewer than 2 members.
2. `computeBundlePoint` — for each group, the centroid of every member
   edge's own straight-line midpoint. A soft pull target, not a literal
   on-canvas anchor.
3. `getBundledPath` — a cubic bezier per edge, with each control point
   pulled from that edge's own endpoint toward the shared bundle point by
   a fixed strength (`0.6`). At `strength=0` this degenerates to the
   ordinary straight line (verified directly — see
   `tests/ui/edgeBundling.test.js`); at `1` both control points collapse
   onto the bundle point, an unreadably sharp kink — `0.6` was chosen as a
   visible-but-not-degenerate middle ground, the same kind of tuned
   constant `computeBowControlPoint`'s own `0.35`/`PARALLEL_SPACING`
   already are in `edgeGeometry.js`.
4. **Attachment aims at the bundle point too, not just the curve's
   middle.** `CausalLinkEdge.jsx` calls `edgeGeometry.js`'s existing
   `getNodeBorderPoint(node, bundlePoint)` directly for a bundled edge —
   simpler than the ordinary case's two-pass
   `getFloatingEdgeParamsWithBow` (which has to derive a control point
   from a preliminary straight line first, because the ordinary case
   doesn't already know where its curve is heading). Aiming attachment at
   the SAME point the curve bends toward keeps the entry/exit angle
   consistent with the rest of the bundle instead of kinking right at the
   node boundary.

**Computed once per render in `VisualDesigner.jsx`, keyed by rendered edge
id** (`bundlePointByEdgeId`), off `ghostAwareEdges`' own already-resolved
source/target ids (so bundling groups by what's actually ON SCREEN — a
ghost's own position, not the underlying variable's primary — same
"render what you see" principle Ticket 4's ghost rerouting already
established) and `fittedNodes`' live centers (`liveNodeCenter`, tracking
an in-progress drag the same way every other live-canvas computation in
this file does). Passed through as `data.bundlePoint`, read by
`CausalLinkEdge.jsx`.

### This is a rendering change, not a topology change

Bundling never touches `model.causalLinks`, edge routing decisions
(ghost/collapse rerouting, satellite suppression), or the crossing COUNT
`layoutMetrics.js` measures — that module's own comment already explains
why it treats every edge as a straight line rather than modeling the
rendered curve: a curve's bow only ever pulls two lines further apart,
never closer, so a straight-line proxy is a stable, deliberately
pessimistic simplification that isn't meant to track cosmetic routing
changes like this one. `layout-baseline.md` is unchanged by this ticket —
there is nothing for it to measure here that it already doesn't.

## Consequences

**Good:**
- The genuinely new piece of this ticket (bundling) is scoped narrowly and
  built as a pure, directly-testable module (14 new tests,
  `tests/ui/edgeBundling.test.js`), continuing the jsdom-workaround pattern
  established in Tickets 3-4 (no edge ever renders as a DOM node under this
  repo's test setup — see ADR-027's "Findings").
- Zero risk introduced to the two already-shipped features (focus mode,
  collapse) — neither was touched.
- Reuses `edgeGeometry.js`'s existing `getNodeBorderPoint` for bundled
  attachment rather than inventing new border-point math.

**Trade-offs:**
- The bundle strength (`0.6`) and the "2+ members" grouping threshold are
  fixed constants, not user-tunable — consistent with this series' other
  fixed layout constants (`laneLayout.js`'s `REFINEMENT_PASSES`,
  `edgeGeometry.js`'s own bow range), not a regression specific to this
  ticket.
- Bundling only ever groups by lane PAIR, not by finer sub-groups within a
  pair (e.g. edges converging on the exact same node vs. spread across
  several) — a true hierarchical bundling algorithm would nest bundles at
  multiple scales; this is a single-level approximation, chosen because
  UK Power's actual cross-lane structure (mostly single-hub-to-single-lane
  fan-outs, per ADR-027/ADR-028's own root-causing) doesn't yet demonstrate
  a need for the added complexity.
- No end-to-end rendered-curve verification exists (same pre-existing
  jsdom/React-Flow limitation as every other edge-rendering decision in
  this series) — `getBundledPath`'s degenerate-strength-0 and
  midpoint-pull-direction behavior is verified at the pure-function level,
  one step removed from what a user actually sees on screen.
