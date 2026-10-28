# ADR-030: Layout Spacing and Import-Parity Amendments

**Status:** Accepted
**Date:** August 2026

## Batch 13 amendment — balanced initial sub-model placement

New multi-sub-model layouts reuse the existing SD-aware internal arrangement,
then choose the initial fold states before placing whole groups. Candidate
serpentine shelves try every column count, scoring visible footprint aspect
ratio, unused area and cross-sub-model relationship distances. Existing lane
relationship ordering keeps connected groups close without a new graph engine.
The target aspect ratio comes from the available canvas/viewport on model-open
and import paths; headless callers use a deterministic 1.5 default or pass one.

Collapsed footprints use the existing 160px box width, minimum height, wrapped
label allowance and headline row. Observed dimensions override these pre-DOM
estimates. Expanded footprints use actual member extents, existing docking,
padding and headers. The container geometry function is shared with rendering.
Only rigid translations are applied after the internal layout has been made.

The best shelf candidates use Batch 12's collision resolver, extended to accept
fixed node/ghost obstacles. Groups with pinned members or pinned ghost instances
remain fixed. Ghost entries themselves are never moved or recreated by initial
packing. Independent unassigned variables get a distinct region beside or below
the group pack; pinned unassigned nodes remain fixed obstacles. Docked constants
retain existing consumer/ownership rules, including coupled cross-group limits.

Saved layouts are never judged invalid by aspect ratio or overlap. Complete
layouts with distinct coordinates stay untouched; partial maps are backfilled
without moving saved coordinates. Coincident maps with existing pins or ghosts
are conservatively retained without inferring provenance. Only absent or truly
degenerate unestablished maps receive automatic initial packing. Reopening a
generated layout is a no-op; persistence format is unchanged.

Existing models can opt in through Full diagram → Layout → Reset all with all
sub-models shown, retaining that command's primary-pin reset semantics. Scoped
resets and ordinary tidy retain their existing behaviour. Subsequent explicit
folds use Batch 12 reflow and also reserve the independent unassigned region.
No automatic pin/ghost creation, equation changes or continuous reflow is added.

## Context

A user review of the shipped "Loop Canvas Layout" series (Tickets 1-5,
ADR-025 through ADR-029) against a real pasted UK-power-style model
surfaced four defects, with a screenshot as evidence:

1. **Auto-layout doesn't happen on paste/import** — the SD-aware layout
   only ever appeared after manually clicking "⇄ Auto". This had to be
   fixed for every import mechanism (paste, file upload, XMILE, templates,
   AI/interview designers, opening a legacy model), not paste alone.
2. **Nodes are pushed too close together** by the auto-layout itself.
3. **Edge arrowheads land on satellite chip rows** docked under their
   consumer node, instead of clearing them.
4. **Some curves are strange** — long sweeping detours on cross-lane
   bundled edges, with their +/− polarity badges stranded mid-canvas far
   from the visible curve.

This ADR documents the root cause of each and the fix, continuing the
same pure-module, metrics-verified conventions ADR-025 through ADR-029
established.

## Decision

### Defect 1 — one shared pipeline, not two implementations that happen to agree

Root cause: import/create paths (`prepareNewModelJson.js`,
`AIDesigner.jsx`, `InterviewDesigner.jsx`) all called `backfillGraphPositions`
(`autoLayout.js`) — the OLD flat-dagre engine, not `computeSDAwareLayout`
(`laneLayout.js`) the manual "⇄ Auto" button actually runs via
`VisualDesigner.jsx`'s `handleSDAwareLayout`. Two separate implementations
of "lay this model out" is how they drifted apart in the first place, and
`backfillGraphPositions` only fills in a position for a variable with **no
entry at all** — a pasted model carrying ANY coordinates (even an
all-identical/all-zero garbage map) was returned completely unchanged,
which is what actually read to the user as "auto-layout didn't happen."
Opening an existing model with no layout, and duplicating one, applied no
layout at all.

**Fix: extract the button's exact sequence into a shared pure module,
`layoutPipeline.js`, and make every entry point call it.**

- `runSDAwareLayoutPipeline(model, opts)` — `classifySatelliteConstants`
  → `computeSDAwareLayout` → merge over existing `graph.nodes` →
  `applyAutoGhostPolicy`. This is `handleSDAwareLayout`'s old body,
  unchanged, just extracted; that function is now only the React-state
  wrapper around it. Making "button == import" a property of ONE function
  existing, rather than two call sites re-verified to agree, is what
  makes divergence structurally impossible going forward.
- `hasMeaningfulLayout(model)` — three-way, not a single threshold:
  - **Nothing positioned at all** → not meaningful. Every built-in
    template ships `graph.nodes: {}`; a fresh AI/interview draft is the
    same.
  - **Some positioned, some missing** → meaningful. Preserve every
    existing position exactly, gently backfill only the gaps
    (`backfillGraphPositions`'s existing per-id fill) — the ordinary
    steady state of a real model that just grew one new variable. A
    single "≥50% positioned" ratio was tried first and **failed a real
    unit test** (`prepareNewModelJson.test.js`'s own "a partial layout
    keeps its own positions" case) by silently relaying out an
    already-positioned variable just because a sibling was new — three
    outcomes, not one ratio, is what a single threshold can't express.
  - **Fully positioned, but every entry is the exact same point**
    (all-(0,0), raw LLM output, a hand-built JSON with no layout in
    mind) → not meaningful, full pipeline. This is the actual "paste
    garbage" defect: `backfillGraphPositions`' own "nothing missing"
    check returned such a model completely unchanged.
- `ensureImportedModelLayout(model)` — the entry point every call site
  actually uses: `hasMeaningfulLayout` → gentle backfill; else → the full
  pipeline, **including auto-ghosting** (confirmed decision: an import
  gets full parity with the button, not a partial imitation of it).

**Touch points**: `prepareNewModelJson.js` (paste/file/XMILE/templates),
`AIDesigner.jsx`, `InterviewDesigner.jsx`, `ModelDetail.jsx` (applied to
`fullModel` BEFORE it becomes both `rawModel` and `savedModel`, so
`isDirty` stays false on open — the computed layout persists only on the
user's own next save, same as any other pending edit). `duplicateModel`
(`db/models.js`) is unchanged by design: it keeps the source's layout
verbatim; a layout-less source gets fixed the next time it's opened.

**Why not a first-mount layout effect in `VisualDesigner.jsx` instead**
(computing the pipeline once the canvas has real measured sizes)?
Rejected: it needs a second frame for `ResizeObserver` measurement
(a visible reflow "jump" on open), firing `onChange` at mount pushes an
undo entry and marks the model dirty immediately (the beforeunload
"unsaved changes" warning firing on a model the user only opened),
`readOnly` mode has no `onChange` at all to call, and it does nothing for
`capture-layout-baseline.mjs`'s headless measurement. The whole button
pipeline is already pure JS with zero React/DOM dependency — the only
thing a pre-mount call loses is measured sizes, which merely refine
`NODE_SHAPES` defaults for long-wrapped-name nodes; that's an acceptable,
already-precedented gap (every other pre-mount layout call in this
codebase has the same one).

**A satellite constant gets no `graph.nodes` entry on a fresh full-pipeline
layout** — this is correct, not a bug: it renders docked (a live position
computed from its consumer every render, never stored), exactly the same
as it wouldn't after clicking the button. `prepareNewModelJson.test.js`'s
old "every variable has a position" test predated this and needed
updating, not the pipeline.

### Defect 2 — spacing constants that never actually reserved what they claimed to

All in `laneLayout.js`. Four independent under-reservations compounded:

| What | Old | New | Rationale |
|---|---|---|---|
| Aux/constant vertical gap | flat `AUX_RANK_STEP=110`, height-blind (an 84px aux left only ~26px clearance) | height-aware cumulative bands, `AUX_VERTICAL_GAP=60` | matches `computeAutoLayout`'s own dagre `nodesep: 60` used everywhere else in the same layout |
| Aux/constant horizontal gap | `AUX_MIN_GAP=20` | `AUX_MIN_GAP=60` | same parity — the aux band was 3-4x tighter than the rest of the layout for no principled reason |
| Lane-to-lane gap | flat `LANE_GAP=100` between raw MEMBER BOUNDS | `LANE_BORDER_GAP=48` between member bounds, PLUS explicit sub-model container chrome (`SUBMODEL_PADDING`, `SUBMODEL_HEADER_HEIGHT`, moved from `VisualDesigner.jsx` to `nodeShapes.js` so `laneLayout.js` can import them) | 100px measured between bounds rendered as 24px — and NEGATIVE once a chip row was involved — between the actual drawn CONTAINER BORDERS, because the old gap never accounted for that chrome at all; 48px between bounds now renders as a stable 48px between borders |
| Docked satellite chip rows | invisible to every stage | reserved everywhere via `effectiveExtent`/`chipRowExtent` (`satellites.js`, new) | no engine reserved the ~28px below a consumer nor the row's horizontal overhang (2 chips = 132px under an 84px node) |

Two more fixes bundled into the same pass:

- **A latent unit bug**: same-rank sibling spacing computed `centerGap` in
  TOP-LEFT `x` coordinates, correct only when every member at that rank
  happens to share the same width — true by accident (constants/
  auxiliaries were always uniform width) until table functions (76px)
  started sharing a rank with auxiliaries (84px). Fixed by computing
  barycenters and the overlap-resolution sweep in actual CENTER-space,
  converting back to top-left only when writing the final position.
- **Table functions were never positioned at all** (`layoutOneLane`
  handled only stocks/flows/auxiliaries/constants) — a genuine
  regression, since they were bucketed by `groupBySubModel` and counted
  toward "non-empty lane" but then silently fell through every placement
  and bounding-box calculation. Now ranked and positioned alongside
  auxiliaries (fed by causal links, no fixed position of their own — the
  same rule); `laneMemberIds`, `anchorMembers`, and `laneOf` — the three
  other places table functions were separately missing — fixed too.

`autoGhosting.js`'s `findClearPosition` also gained a `CLEAR_MARGIN=24`
inflating the candidate box before its overlap test — the original
zero-margin test let a fresh ghost land exactly touching, or against a
node grown past its `NODE_SHAPES` default, genuinely overlapping, a
neighbor.

### Defect 3 — edge attachment made chip-row-aware, not chips repositioned

Considered moving chips instead. Rejected: chip position must stay
deterministic (ADR-026), and a causal link attaches from an arbitrary
angle, so no chip layout is universally safe from every approach.

**Original fix (superseded — see "Post-merge correction" below): widen
the effective attachment BOX.** `satellites.js`'s `applySatelliteDocking`
stamps `data.dockedChipCount` on the CONSUMER node (identity-stable — a
new object only when the count actually changes) — this part still
stands. The first version then widened the node's ENTIRE effective shape
via `expandNodeBoxForChips(node, chipCount)` before computing ANY
attachment point, for every approach direction — this was wrong; see
below.

### Post-merge correction — attachment direction was distorted for every approach, not just from below

After this ADR's fix shipped, a real screenshot from the user (a 3-chip
consumer, `subsidy_generation_cost`, with an incoming edge from a ghost
positioned up-and-to-the-right) showed the arrowhead still attaching near
the bottom of the node — by the chips — instead of the right side
actually facing the source. Root cause: `expandNodeBoxForChips` widened
the node to `max(width, chipRow.width)` for a 3-chip row that's 200px
wide, versus an 84px auxiliary's own diameter — `getNodeBorderPoint` then
treated the whole node as one flat, wide ellipse for EVERY direction, not
just approaches from underneath, skewing the "nearest boundary point
toward the target" calculation toward that ellipse's top/bottom for most
target directions. The chip row only ever renders below its consumer;
widening the shape for every direction was the actual bug, not the original
intent (clearing the chip row for edges genuinely approaching from
underneath).

**Corrected fix**: compute the border point on the node's TRUE (unwidened)
shape exactly as every other node already does, then apply a narrowly
scoped, direction-aware nudge — `edgeGeometry.js`'s `avoidChipRow(point,
node, chipCount)` — only when that natural point already lands within the
chip row's own horizontal span AND in roughly the bottom 25% band of the
node (`CHIP_AVOID_BAND`). Every other direction (side, above, steep
diagonal) is returned completely untouched:

```js
export function avoidChipRow(point, node, chipCount) {
  if (!chipCount) return point;
  const chipRow = chipRowExtent(chipCount);
  const bottom = node.cy + node.height / 2;
  const bandStart = bottom - node.height * CHIP_AVOID_BAND;
  const withinChipSpan = Math.abs(point.x - node.cx) <= chipRow.width / 2;
  if (!withinChipSpan || point.y < bandStart) return point;
  return { x: point.x, y: bottom + chipRow.height };
}
```

`CausalLinkEdge.jsx`/`PipeFlowEdge.jsx`'s `toFloatingNode`/`toNode` revert
to the plain, unwidened shape; each component instead reads
`dockedChipCount` off the node's own `data` and applies `avoidChipRow` to
the border point AFTER `getFloatingEdgeParamsWithBow` returns it (both
ends), before handing the coordinates to `getFloatingCurvedPath`.
`edgeBundling.js`'s `getBundledEdgeParams` gained two optional params
(`sourceChipCount`/`targetChipCount`, default 0) applying the same
per-end nudge to its own `getNodeBorderPoint` results.

Accepted trade-off (unchanged from the original intent): an edge
genuinely approaching a chip-bearing node from underneath still clears
the chip row rather than landing on it — only the previously-broken
*other* directions are fixed.

**No change** to `laneLayout.js`'s `effectiveExtent`, `layoutMetrics.js`'s
`effectiveNodeDim`, or `autoGhosting.js`'s `effectiveBoxFor` — those widen
a node's bounding box for SPACING/COLLISION purposes (direction-agnostic
rect-overlap checks), a still-correct use of the same "reserve the chip
row's footprint" idea. Only the edge-attachment-DIRECTION logic was wrong.

### Third post-merge correction — the chip-avoidance nudge itself overshot for off-center approaches

A further real report, root-caused directly against a pasted model:
`annual_carbon_cost` (2 docked chips) has an incoming edge from
`annual_emissions` whose natural attachment lands 24px to the side and
34px below the node's own center — comfortably inside its true 42px
radius, and correctly recognized by `avoidChipRow` as "approaching from
underneath." The nudge itself was the bug: it held the point's X fixed
and pushed Y down by the chip row's height, which is only correct when
the point is already dead-center. For anything off-center, holding X
fixed while pushing Y walks the point outside the node's actual CURVED
boundary — computed exactly: this real point ended up 74px from center,
32px of visibly empty space past a node whose radius is 42px. The
arrowhead read as floating, disconnected from the node entirely.

Fix: instead of a fixed vertical push, `avoidChipRow` re-derives the
border point on an ellipse (or rect, for a stock-shaped consumer)
stretched taller by the chip row's height, using the ALREADY-COMPUTED
near point as the aim target — `(point.x - node.cx, point.y - node.cy)`
is already proportional to the true source→target direction (`getCircleBorderPoint`/
`getRectBorderPoint` scale both axes by the same factor), so this re-clips
along that same direction instead of an arbitrary vertical line. The two
formulas agree exactly when the approach is dead-center (`dx = 0`) — this
is a strict generalization of the previous fix, not a behavior change for
the case its own tests already covered — and tapers gracefully instead of
overshooting for every other angle. The same real edge now lands ~55px
from center before the arrowhead gap, ~13px past the true boundary
instead of ~32px — proportionate to the chip row it's clearing, not a
disconnected float.

### Post-merge addition — a small gap so the arrowhead doesn't touch the node border

Separately reported: an edge's arrowhead (always the target end) landed
exactly ON the node's rendered boundary with zero visual buffer — most
noticeable on a constant's small 76px circle, but the underlying cause
(no gap was ever built in) is general, not constant-specific.
`edgeGeometry.js`'s new `pullBackFromCenter(point, cx, cy, gap =
ARROW_GAP)` (`ARROW_GAP = 4`px) pulls the FINAL target-end attachment
point back toward the node's center along the same line, clamping at the
center rather than overshooting for a point already inside the gap
distance. Applied to the target end only, after chip avoidance, in every
place a final attachment coordinate is produced (`CausalLinkEdge.jsx`,
`PipeFlowEdge.jsx`, `edgeBundling.js`'s `getBundledEdgeParams`) — the
source end (a plain line start, no marker) is left untouched, since
pulling it back too would leave a gap with no marker shape to visually
bridge it.

### Post-merge addition — de-emphasizing the fixed connection-point dots

General feedback, not tied to one screenshot: "arrowheads aren't clear."
Cross-checked against how established SD tools (Stella/iThink, Insight
Maker, Vensim) handle causal-link connectors — all three share the same
convention this codebase's floating-edge routing already matches (a thin
curved line, a single arrowhead at the target end only, the polarity
symbol at the connector's own midpoint) with one exception: none of them
render any PERMANENT connection marker on a shape's boundary at rest.

This codebase does: every node renders fixed `<Handle>` dots at its four
cardinal points (left/top/right/bottom), purely so a new connection can
be dragged FROM a node (`onConnect`). Since actual edge attachment is
computed independently and can land anywhere around the boundary (this
whole ADR), a real arrowhead can end up sitting directly on top of one of
these decorative dots — plausibly a real contributor to "not clear",
alongside the geometry bugs above.

Fixed in `reactFlowHandleChrome.css` (renamed from `reactFlowMobile.css`,
which now undersold its scope): the dots fade to 35% opacity at rest,
returning to full opacity on hover of the node (or the dot itself) or
when the node is selected — still fully functional to drag from, just no
longer competing with a real arrowhead when nothing's being dragged.
Scoped to `pointer: fine` only — a touchscreen has no reliable
hover-before-touch state to reveal them again, so touch devices (already
enlarged by this file's existing mobile rule) keep their dots always
visible rather than losing a discoverable way to start a connection.

### Post-merge addition — a visible indicator for pinned nodes

Related discoverability gap, same conversation: pinning (ADR-026) had no
per-node visual at all — the only way to tell a node was pinned was to
right-click and read the context menu's label, and since dragging any
node auto-pins it, a node could silently end up pinned with nothing on
the canvas hinting at it. See ADR-026's own "Post-merge addition" section
for the fix (`nodes/PinnedBadge.jsx`) — documented there rather than
duplicated here since it's pinning's own ADR, not this one's.

### Defect 4 — capping bundle pull by distance, not by a fixed strength

`edgeBundling.js` (ADR-029) pulled every bundled edge's curve toward the
group centroid at a FIXED strength (0.6) regardless of how far that
centroid actually sat from the edge's own chord — an edge whose endpoints
happened to be far from the rest of its bundle's centroid swept in a
grotesque, unreadable detour, and its polarity badge (placed at the
curve's own midpoint) rode along, appearing stranded mid-canvas nowhere
near the visible line between its actual endpoints.

For that construction, the curve's midpoint deviates from the chord
midpoint by exactly `0.75 · strength · d`, where `d` is the bundle
point's own distance from the chord midpoint (control points are
`lerp(endpoint, bundlePoint, strength)`; substituting into the cubic
bezier's `t=0.5` formula and simplifying against the plain chord midpoint
isolates this term). Solving for the strength that caps this deviation at
a fixed pixel budget:

```js
const MAX_BUNDLE_PULL = 80; // px
sEff = d > 1e-6 ? Math.min(strength, MAX_BUNDLE_PULL / (0.75 * d)) : strength;
```

`getBundledEdgeParams` (new export, `edgeBundling.js`) — takes both ends'
floating-node boxes rather than pre-computed border points, mirroring
`edgeGeometry.js`'s own `getFloatingEdgeParamsWithBow` two-pass shape:
derive the capped control points from each node's own CENTER first, THEN
attach each end toward THOSE capped points (not the raw shared bundle
point) so the entry/exit angle also stops warping toward a distant
centroid, not just the curve's mid-bow. `CausalLinkEdge.jsx` collapses to
one call. Nearby edges (`d` small enough that the uncapped strength was
already under budget) render identically to before — this only softens
the genuinely far case. Bundle grouping itself (`computeBundlePoints`,
2+ members sharing a lane pair) is unchanged.

### Metrics: closing the exact blind spot that made "0 overlaps" vacuous

`layoutMetrics.js` gained two columns:

- **`minNodeClearance`** — the standard axis-aligned-rect gap (the larger
  of the two axes' own separation; negative when both axes overlap,
  representing the shallower axis' penetration depth — the same quantity
  a SAT-style collision resolver would use as its minimum push-out
  distance). `null` with fewer than 2 nodes.
- **`tightPairCount`** — pairs closer than `TIGHT_CLEARANCE_THRESHOLD =
  24` (matching this codebase's existing "a real gap" convention:
  `autoGhosting.js`'s `CLEAR_MARGIN`, `nodeShapes.js`'s
  `SUBMODEL_PADDING`) without technically overlapping — the "crammed
  together" complaint the original strict-AABB `nodeOverlapCount` alone
  was blind to.

`buildLayoutMetricsInput` gained optional `measuredSizeByNodeId`/
`chipCountByConsumerId`, using the exact same `effectiveExtent`
convention as `laneLayout.js` — omitting either reproduces the precise
pre-ADR-030, NODE_SHAPES-only, chip-blind sizing every earlier phase's
numbers were computed with (Phase 0-3 stay meaningful as fixed historical
comparison points); passing them (Phase 4 on) is what lets these two new
columns, and `nodeOverlapCount`, finally see what the canvas actually
renders.

**New fixture, not an edited one**: `tests/fixtures/table-fn-clinic.json`
(14 variables — 2 stocks, 2 flows, 3 auxiliaries, 2 table functions, 5
constants, 2 sub-models plus one deliberately ungrouped auxiliary). The
three existing fixtures all happen to contain **zero table functions**, so
none of them could ever exercise the table-function placement omission
above, or demonstrate a measured/chip-row size divergence on that kind.
Purpose-built rather than editing an existing fixture — mutating one would
silently rewrite an earlier phase's historical baseline row.
`capture-layout-baseline.mjs` gained a Phase 4 section that calls
`runSDAwareLayoutPipeline` directly (not a bespoke re-implementation of
its steps) — using the shared pipeline in the measurement script IS the
proof that "import path == button path" holds for these fixtures too.

### A real bug the metrics table itself caught before shipping

The first version of this amendment left `autoGhosting.js`'s own
existing-box construction chip-blind: `applyAutoGhostPolicy` built
collision boxes for already-positioned primaries using the bare
`NODE_SHAPES` size regardless of whether that primary had a satellite
chip row docked under it. Running the new Phase 4 baseline capture
surfaced a genuine 1-node overlap on UK Power (−22px minimum clearance) —
a fresh auto-ghost had landed within a chip-bearing consumer's real,
wider rendered footprint. Fixed by threading the same
`chipCountByConsumerId` derivation `laneLayout.js`/`layoutMetrics.js`
already use into `applyAutoGhostPolicy` (new optional
`satelliteByConstantId` parameter, `effectiveBoxFor` helper) — `layoutPipeline.js`
passes it through automatically. `capture-layout-baseline.mjs`'s Phase 3
call site is deliberately left un-migrated (no 4th argument) so its
numbers stay the fixed historical comparison point Phase 0-3 already are.

This is exactly the class of bug `layoutMetrics.js` exists to catch —
caught by it, before landing, the same way ADR-027's field-name mismatch
and fixed-sibling-gap bugs were caught during Ticket 3's own development.

### Second post-merge round — short-chord loops, over-eager bundling, and focus mode ignoring ghosts

Three more real-model reports, each root-caused and fixed independently.

**Adjacent nodes rainbow-loop instead of connecting directly.** Every
causal link's bow had a `min: 40`px floor regardless of chord length
(`computeBowControlPoint`, `edgeGeometry.js`), and both endpoints attach
*aimed at the bowed control point*, not at each other. For two nodes
sitting right next to each other (a ~150px chord, common between a
consumer and a ghost placed near it, ADR-015/028), a 40px bow rotates
each endpoint ~30° away from actually facing the other node — a link
that should read as a near-direct connection instead left from one
node's top, arced high over the gap, and dove into the other's top.
Screenshot-confirmed, three examples across the same model.

Fix: `computeBowControlPoint` now scales the bow proportionally with
chord distance below a new `FULL_BOW_DISTANCE = 320`px, reaching 0 as the
chord approaches 0. `parallelIndex`'s fan-out spacing (fanning +/- pairs
between the same nodes apart) stays unscaled — siblings must stay
separated at any distance. Long chords (≥ 320px) are bit-for-bit
unchanged.

**The ramp almost broke the pipe/causal-link loop it wasn't targeting.**
A causal link that shares its pair with a physical pipe (`opposeSide`,
set once — `VisualDesigner.jsx`'s `opposePipe`, e.g. an adoption flow
whose own equation reads the stock it fills) is deliberately bowed to the
*opposite* side from the pipe, so the pair reads as a loop instead of one
line. A flow sits directly next to its own stock far more often than
not — exactly the short-chord case the ramp targets. Ramping both the
pipe and its opposing causal link down by the same factor shrinks their
*absolute* separation toward zero as the chord shortens: a typical
adjacent flow/stock pair went from ~43px apart (before any of this
round's changes) to ~9px with the ramp applied — the causal link reading
as landing right on the pipe, "two arrows stacked on each other" (the
report that caught this, before it shipped). Fix: the ramp is skipped
entirely when `opposeSide` is true, so that pairing keeps its full,
un-ramped bow at any distance; the pipe's own call (`opposeSide` always
false) still ramps normally, since a physical connection between adjacent
nodes reading as near-straight is the desired look regardless of whether
it has an opposing causal link.

**Cross-lane bundling pulled short, already-local edges into a distant
corridor.** Cross-lane classification (`bundlePointByEdgeId`,
`VisualDesigner.jsx`) goes by the underlying *variables*' sub-models, but
an edge can render between two *instances* that already sit right next
to each other — typically because a ghost was placed to make exactly
that reference local. Bundling such an edge toward a corridor centroid
computed from other (possibly far-away) members' midpoints reproduced
the same "adjacent nodes joined by a loop toward something distant" look,
this time driven by `MAX_BUNDLE_PULL` rather than the plain bow. Fix: a
new `MIN_BUNDLE_CHORD = 240`px in `edgeBundling.js`'s `computeBundlePoints`
excludes any edge whose *rendered* chord is already shorter than that
from bundling altogether — it renders the ordinary way, and no longer
drags its bundle's centroid toward its own already-short position either.
A pair left with only one eligible member after this filter has no
bundle at all (mirrors the existing lone-edge behavior).

**Focus mode highlighted the wrong instance for a ghosted variable.**
`focusNeighbors` (which node ids stay undimmed in Focus mode) was built
from the raw model `edges`, not from `ghostAwareEdges` — the ghost/
collapse-resolved set actually rendered. A causal link resolved to a
nearby ghost instance (`resolveNearestInstancePair`, ADR-015) lit up the
far-away, likely-unconnected primary instead of the ghost the edge
actually draws to, and the rendered edge itself (filtered against the
same stale set) vanished under focus. Fix: `focusNeighbors` now walks
`ghostAwareEdges`, seeded with *every* rendered instance of the focused
variable (primary + ghosts, via `ghostInstancesByVariableId`) rather than
just the clicked node id, so focusing a variable whose consumers attach
to its ghosts still shows those connections.

## Consequences

**Good:**
- Import/create/open and the manual button now share one function
  (`runSDAwareLayoutPipeline`) — divergence between them is no longer
  possible to introduce by accident in a future change to either.
- Zero node overlaps AND zero tight pairs (<24px) on every fixture,
  including the new table-function-exercising one — verified by a metric
  that can actually see chip rows and measured sizes, not merely one that
  happens to read zero.
- The bundling cap is a pure, narrowly-scoped, backward-compatible
  addition — a nearby edge's rendering is bit-for-bit unchanged.

**Trade-offs:**
- `hasMeaningfulLayout`'s three-way classification, `MAX_BUNDLE_PULL`
  (80px), `TIGHT_CLEARANCE_THRESHOLD`/`CLEAR_MARGIN` (24px), and the new
  spacing constants are principled (parity with existing dagre/chrome
  values already in this codebase) but ultimately tuned numbers — a
  screenshot-driven adjustment round after real use is expected, the same
  as every other layout constant in this series.
- A circle node with 2+ satellite chips gets a purely horizontal
  arrowhead that stops short of the visible circle boundary by the chip
  row's own overhang — accepted over the alternative (an arrowhead
  landing on the chips themselves).
- Opening a legacy model with a degenerate layout now silently changes
  what it looks like the moment it's opened (persisting only on the
  user's next save) — an intentional UX decision (confirmed), not an
  oversight; a read-only collaborator sees the computed layout only for
  that session.
