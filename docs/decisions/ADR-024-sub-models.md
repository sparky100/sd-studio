# ADR-024: Sub-Models — Collapsible Containers, Upgrading Sectors

**Status:** Accepted
**Date:** 2026-08-08

## Batch 12 amendment — collision-aware folding

Design expand/collapse (including Expand all / Collapse all) prepares fold state
and resolved positions as one model change. A measurable canvas first previews
the new geometry locally for ResizeObserver; nothing is saved during this
measurement. Observed member and collapsed-label sizes are cached per model.
The wait is bounded to twelve animation frames; hosts that cannot measure use
the existing node-shape fallbacks. Undo/Redo therefore restores fold state and
all translations together, through the existing history and persistence path.

Collision detection uses the same build, satellite docking and container refit
as rendering: member extents, measured sizes, headers, padding and collapsed
boxes. Repair collisions involving changed groups and any existing overlaps,
without repacking distant, non-overlapping groups. Prefer keeping
the selected group's members anchored and translate colliding neighbours as
rigid units, using the nearest clear horizontal/vertical escape and the existing
48px boundary gap. Every destination is checked against all visible containers;
the bounded deterministic pass does not create new collisions or oscillate.
Collapse does not compact the canvas or move unrelated groups to reclaim space.

A group with pinned primary members cannot translate. A pinned ghost also
blocks translation of its owner where the existing movement rules would carry
that instance. Automatic movement never creates or clears pins or ghosts.
Moved ghosts keep IDs, references and metadata. Ownership remains source-based.
Hidden sub-models are not moved; Stocks & flows writes only its own primary
position map. Read-only replay keeps its existing fold-only behaviour.

Remaining overlaps are reported non-disruptively by name in Model → Health.
Two fixed groups stay where they are. Cross-sub-model satellite docking can
also make rigid separation impossible: a chip belongs to one group while its
visible position follows a consumer in another. Such coupled groups are kept
fixed and reported, rather than breaking ownership or changing internal offsets.
This batch does not redesign docking, initial layout, other diagram layouts or
hidden-group placement. Later text/geometry edits do not trigger background
reflow; the next explicit fold uses the latest observed dimensions.

## Context

`docs/decisions/ADR-007-sectors.md` gave the Visual Designer a flat
`sectors: [{id,name,color}]` registry plus an optional `sectorId` on each
stock/flow/auxiliary/constant — a color tag a filter panel could dim/
highlight by. It explicitly evaluated `@xyflow/react`'s native `parentId`/
`extent:'parent'` grouping and declined it as too large a rendering-risk
lift for that MVP, naming it "the documented upgrade path, not something
this ADR forecloses." `docs/roadmap-ideas.md`'s "Sectors v2 — true
collapsible sub-models" sketched exactly this follow-up: spatial grouping,
collapse into a summary node, no schema migration needed since
`sectorId`/`sectors` were already the foundation.

This ADR executes that upgrade. Large models need a way to organize and
de-clutter both while building (Design view) and while reviewing a run
(Run/Flow-replay view) — and those two views already share one canvas
component (`VisualDesigner.jsx`, mounted `readOnly` for Flow/Replay), so
collapsing a sub-model in one is, by construction, the same feature as
collapsing it in the other.

**Cross-app research grounding**, used to choose the interaction model
rather than to copy any single app wholesale:
- **Stella/iThink "modules"** — a module input is literally a *ghost* of a
  variable at another hierarchy level. This codebase already has ghosts
  (`src/ui/visual-designer/ghosts.js`, ADR-015) — the strongest signal that
  a sub-model's boundary-crossing edges should extend that machinery, not
  invent a parallel one.
- **draw.io/diagrams.net containers** — the right interaction model for
  *canvas-level* collapse: a fold toggle shrinks a container to a small
  labeled box, and edges crossing the boundary reroute to the container
  itself rather than vanishing. Figma's frames (which only collapse in the
  *layers panel*, never on canvas) are the wrong analog for what was asked.
- **Simulink referenced subsystems / AnyLogic composite agents** — the
  *harder* tier of reuse: a template whose edits propagate live to every
  instance, shareable across models. Deliberately **not** built here (see
  Trade-offs below) — named as the future upgrade path, the same way
  ADR-007 named `parentId` as its own.
- **Vensim "views are windows onto one flat model, not structural forks"**
  — the justification for making collapse a pure view-state flag, never a
  data fork: the underlying `causalLinks`/`flows` arrays are completely
  unaffected by collapse state.

## Decision

### Schema: `sectors` → `subModels`, additive and backward-compatible

```js
subModels: [{ id, name, color, headlineVariableId: null }]  // was: sectors
```
Each stock/flow/auxiliary/constant's `sectorId` becomes `subModelId` —
same optional-field mechanics ADR-007 already established (absent = no
membership, disappears for free when the variable is deleted). Table
functions and annotations stay excluded, same rationale ADR-007 gave for
table functions being tightly coupled to one owner variable.

Migration is a light, additive, client-side normalizer
(`src/engine/modelNormalize.js`'s `normalizeSubModels`), run once on model
load, **not** a Supabase SQL migration (`model_json` is `jsonb` with no
schema enforcement). The legacy `sectors`/`sectorId` fields are left in
place, untouched, for one deprecation window — read as a fallback
throughout (validator, `computeSectorFiltered`), never written again once
`subModels` exists.

`headlineVariableId` lives on the registry entry (a modeling choice, same
weight as name/color) — the member whose value/sparkline represents the
sub-model when its container is collapsed in Run view.

### Canvas containment: auto-fit "Group," not `parentId`/`extent:'parent'`

Sub-model containers are a new `subModel` React Flow node type
(`SubModelNode.jsx`), but **deliberately do not adopt `parentId`/
`extent:'parent'` node-nesting** — the very upgrade path ADR-007 named.
During implementation, adopting it would have meant converting every
member's stored position to parent-relative and retrofitting that through
`alignmentGuides.js`, `autoLayout.js`, `duplicateNode`'s offset logic, and
this file's own ghost/pipe placement — a materially larger, higher-risk
lift than collapse/reuse actually needed, discovered by tracing exactly the
same "one shape assumed everywhere" risk ADR-015 had already flagged for
`graph.nodes` itself.

Instead, a container's bounds are **computed live from its members' own
absolute positions** every render (`buildSubModelContainers` in
`VisualDesigner.jsx`) — Figma's "Group" semantics (bounds auto-adjust to
content) rather than its "Frame" semantics (an independently-sized/
draggable container). Persisted state is just
`model.graph.subModelLayout[id].collapsed` (a boolean) — no stored x/y/
width/height, following `graph.ghosts`'s precedent of keeping stored state
minimal and letting render-time functions do the resolution.

**Consequence, stated plainly**: dragging the container itself does not
carry its members with it in this v1 — only individual member drags are
supported; the container simply re-fits around wherever they end up next
render. See Trade-offs.

**Where the fit is computed**: `buildSubModelContainers` builds the
containers from `model.graph.nodes`, but that rebuild only refires on a
*structural* model change — `structureKey` deliberately excludes node x/y so
it can never fight an in-progress drag. A container therefore also gets
re-fitted every render from the live React Flow node array
(`refitSubModelContainers`, memoized as `fittedNodes` and read by everything
downstream that derives geometry: the rendered nodes, ghost/collapse edge
resolution, the selection toolbar). Without that second step "bounds
auto-adjust to content" would only hold until the first time someone moved a
member: the boundary would stay frozen where the members were at the last
rebuild, both during the drag and after the drop. This is the same
"derive from live `nodes`, never from `model.graph`" rule ADR-015 already
established for ghost-instance resolution. Two consequences follow from
containers having no geometry of their own, and both are enforced
explicitly: a container is never a drag-time alignment/snap target (it moves
*with* whatever you're dragging), and it is never fed to dagre by
auto-layout (which would both distort the layout with a phantom edge-less
box and write a `graph.nodes` entry nothing reads).

### Collapse/expand and boundary-edge rerouting

Collapsing hides members (`hidden: true` on their React Flow node, not a
delete — positions are never lost) and shrinks the container to a small
labeled box (draw.io's fold-to-a-box pattern). Boundary-crossing edges
reroute to the container: `ghosts.js` gained
`buildCollapsedContainerMap(model)` (a pure `variableId → containerNodeId`
lookup for every member of a *collapsed* sub-model) and
`buildInstancesByVariableId` now accepts it as an optional third argument,
redirecting a hidden member's one instance to its container's center/id.
This is a direct extension of the exact "which physical node does this
edge visually terminate at" resolution ADR-015 built for ghosts — not a
parallel system.

Both causal-link **and pipe** edges are rerouted through this (pipes were
excluded from *ghost*-instance resolution in ADR-015 specifically because
of ghost-ambiguity, which doesn't apply here — a stock/flow has at most one
instance either way, so `resolveNearestInstancePair`'s exactly-one-instance
fast path is what always actually runs). This is safe because
`PipeFlowEdge.jsx` and `CausalLinkEdge.jsx` both ignore their stored
`sourceHandle`/`targetHandle` and recompute attachment points from live
node bounds every render — confirmed by reading `PipeFlowEdge.jsx` before
relying on it. Two members of the same collapsed sub-model wired to each
other both redirect to that one container id and are filtered out
(`source === target`) — internal wiring is invisible while collapsed, same
as draw.io's folded-container behavior.

### Run view: collapse state is shared with Design, not independent

`graph.subModelLayout[id].collapsed` is one persisted value read by both
Design and Run/Flow-replay — not duplicated as separate per-view flags. A
user who collapses "Finance" while building the model wants it collapsed
when reviewing a run too; the opposite (independent state) would mean
every run replay starts from a re-expanded, cluttered canvas regardless of
how carefully the model was organized. The fold toggle is the one
interactive affordance carved out of `readOnly`'s otherwise-blanket
interaction lockout (collapse is a view action, not a model edit) — the
same fine-grained-exception pattern `showInteractive={!readOnly &&
!structureView}` already used for Structure view.

#### Amendment (December 2026): a read-only surface may fold for itself

The "Run-view collapse state is shared with Design" limitation was found in
use: a reviewer could not open a collapsed sub-model in the Run/Results
Diagram, and the fold toggle's write had no `onChange` on that surface. The
model's `graph.subModelLayout` is still the default, but a read-only canvas
now keeps its own `subModelFoldOverride` (`{ [subModelId]: collapsed }`) in
`sd.runViewPrefs.<id>` and renders `withFoldOverride(model, override)`.

- Opening or closing a box in Run, the View menu's fold controls and
  "Expand all / Collapse all" change the override, never the model (no
  edit, no undo entry, Design untouched).
- Focusing a variable (or a sub-model) inside a folded box opens it first in
  Run, so the pending-centre effect can find the node.
- "Use Design's folds" in the View menu clears the override.
- The override is saved with the surface's other view prefs, so it survives
  tab switches and reloads. It is presentation only: it never reaches the
  model file or the published payload.

### Headline sparkline

No new computation. `computeScrubValues`/`computeScrubHistory` already run
once per render and get threaded onto every node's `data.scrubValue`/
`data.scrubHistory`; a collapsed `SubModelNode` reads
`scrubValues[headlineVariableId]`/`scrubHistory[headlineVariableId]` the
same way `StockNode.jsx`'s own value badge/sparkline already does. Design
view has no `simulationResult`, so the collapsed box naturally falls back
to name + member count there, with no extra branching.

### Reuse, v1 scope: grouping and collapse only

Confirmed with the user before implementation: **v1 ships the collapsible
container, not instance-based reuse.** No live-linked template/instance
system, no cross-model library. `duplicateNode`/`duplicateSelectedNodes`
(`VisualDesigner.jsx`) still clone each selected node independently without
remapping internal edges between the duplicated set — a real, pre-existing
gap (duplicating two connected nodes today silently produces two
disconnected copies) that a future pass should fix alongside adding
sub-model-aware duplicate/stamp-out, not fixed in this ADR.

### Zero engine/validator-blocking impact

Restated verbatim from ADR-007: organizational grouping has zero effect on
simulation correctness. `src/engine/` never reads `subModels`/
`subModelId`/`graph.subModelLayout` — confirmed by
`tests/engine/subModelEngineIsolation.test.js`, which runs the same model
with and without those fields populated and asserts bit-identical output.
`validator.js` gains only cosmetic warnings (W8, renamed from its sector
wording; W8b for a dangling/misplaced `headlineVariableId`) — never a
blocking error.

## Consequences

**Good:**
- Sub-models are a straightforward extension of a concept the app already
  understood (sectors) and reuse a proven cross-app precedent (ghost
  resolution) rather than introducing new resolution machinery.
- No new parallel bookkeeping structure for membership — `subModelId`
  disappears for free on variable delete, exactly as `sectorId` already did.
- Collapse/expand works identically in Design and Run view for free,
  because it's genuinely one feature on one shared component, not two.
- The engine boundary is unchanged and provably so (a dedicated isolation
  test, not just code review).

**Trade-offs:**
- **No live-linked template/instance reuse.** Duplicating a sub-model (once
  built) produces a fully independent copy; editing one never propagates to
  another. Simulink's referenced-subsystem model and AnyLogic's composite
  agents are the named future upgrade path, the same way ADR-007 named
  `parentId` as its own.
- **No cross-model library/sharing.** Sub-models exist only within the
  model that defines them.
- **No drag-to-join-a-container gesture.** Membership changes only via
  multi-select "Add to sub-model…" (`SelectionToolbar.jsx`) or a variable's
  own editor field. A drop-target-on-drag gesture is a natural v2 addition.
- **The container itself isn't draggable as a unit.** Only individual
  members are; the container re-fits around them. Adding true
  `parentId`/`extent:'parent'` containment (with "drag moves everyone") is
  the documented upgrade path, contingent on doing the parent-relative-
  coordinate work across `alignmentGuides.js`/`autoLayout.js`/duplicate as
  its own dedicated effort — not something this ADR forecloses.
- **Run-view collapse state is shared with Design by default.** A read-only
  surface may open or close boxes for itself through a per-surface override
  saved with its own view prefs (added December 2026 — see the amendment
  above). The model's fold state is still what Run opens with; the override
  is what the reviewer changed. There is no separate stored "Run starts fully
  collapsed" default.
- **No nested sub-models** (a sub-model can't contain sub-sectors) — flat
  list only, same "single dimension" scope-down ADR-007 chose for sectors.
