# Batch 14 — layout quality audit and corrections

## Audit before implementation

Reviewed `main` at `1acf6aa` before changing implementation. Input: the supplied
UK electricity supplier model, 385 variables, 11 sub-models, 602 stored causal
links, no saved coordinates, fold states, ghosts or pins. The normal import
preparation produces 648 causal links. Model text/formulas are treated as data.

### Existing entry points and behaviour

- `prepareNewModelJson` → `ensureImportedModelLayout` handles imports/templates;
  `ModelDetail` also calls the latter on opening. It protects meaningful and
  partial layouts, backfills missing positions, and defaults large new models
  to collapsed groups (`layoutPipeline.js:48,117`).
- New layouts use `runSDAwareLayoutPipeline` for internal SD-aware lanes, then
  `balanceInitialSubModels` for visible packing. Explicit Full diagram Reset all
  also opts into packing when no sub-model is hidden
  (`initialSubModelLayout.js:42,100`; `VisualDesigner.jsx:3111`).
- Ordinary tidy and scoped resets use the lane engine; Stocks & flows has a
  separate map and pins (`laneLayout.js:862`; `VisualDesigner.jsx:3048`).
- Folding uses `toggleSubModelCollapsed` / `setAllSubModelsCollapsed` →
  `changeSubModelFolds` → `applySubModelFoldChanges`. A bounded local measurement
  preview precedes one persisted change. No continuous reflow is intended
  (`VisualDesigner.jsx:2801–2867`). History restores positions through its
  existing restore token; graph changes are not typing-coalesced.
- Render geometry is build → satellite docking → container refit
  (`VisualDesigner.jsx:240,331,1735`). Actual variable visibility is filtered
  **later**, at `visibleNodeIds` (`VisualDesigner.jsx:3192`).
- `fixedSubModels` protects primary/ghost pins and also marks cross-docked
  ownership pairs fixed; `resolveContainerCollisions` translates rectangles
  around existing fixed obstacles (`subModelCollisions.js:38,61`).
- Satellite status uses formula dependency analysis. Docking remains visual;
  source ownership is still `subModelId` (`satellites.js:104–144`). Ghost creation
  remains explicit and type-guarded. No ghost policy change is needed.
- Saved layered views are browser preferences in `viewPresets.js`, not model
  positions. No dedicated AI-layout-hint consumer was found in this layout path;
  supplied graph positions and opaque model metadata must remain intact.

### Reproduction and verified root causes

1. **Planning/render mismatch for collapsed satellites.** Initial geometry builds
   nodes without their collapsed hidden flags and docks constants. Rendering
   hides members first; `applySatelliteDocking` returns early for a hidden
   consumer (`satellites.js:128`). Refit nevertheless includes hidden members.
   Consequently the planned and rendered collapsed anchors differ.
2. **Missing positions change on reopen.** The internal layout excludes 119
   docked constants. Initial packing skips rows without an existing coordinate.
   Rendering uses `autoPosition`'s global constant index fallback; the next open
   backfills those 119 coordinates with dagre. Thus save/reopen changes geometry
   even though the user has not positioned anything.
3. **False fixed constraints in a collapsed overview.** There are 18 cross-owned
   satellite relationships. Initial planning marks 9 of 11 groups fixed despite
   an empty pin array and all groups being collapsed. Their invisible chips
   defeat balanced packing. This is not dependency ranking imposing a group
   hierarchy: group ordering uses weighted adjacency, not a feedback-loop DAG.
4. **Bounds include undisplayed content.** Full-diagram refit ignores active kind
   filters and per-element hiding; it also includes satellites hidden because
   their consumers are collapsed. Their fallback/remote coordinates inflate
   containers. Visible cross-owned chips are a different case: retaining their
   existing ownership can genuinely prevent rigid separation and must be reported.
5. **Explicit reset origin jump.** With no fixed anchor, initial packing chooses
   `(0,0)` even when called by Reset all on a positioned model. The lane engine's
   existing diagram anchor is lost. Packing should be translation-equivariant.

### Before measurements

Captured with the actual import, docking, container-fit and collision code at
aspect target 1.5; dimensions are canvas units. Inter-group edge length is the
sum of centre-to-centre Euclidean distances for 194 cross-group causal links.
The browser independently confirmed 28 overlaps on the first imported render.

| Scenario | Overlapping container pairs | Width | Height | Aspect | Cross-group edge length |
|---|---:|---:|---:|---:|---:|
| Initial planner prediction | 0 | 709.84 | 10,521 | 0.067 | 784,247 |
| First render geometry | 28 | 709.84 | 464 | 1.530 | 37,208 |
| Reopened prepared model | 1 | 709.84 | 7,185 | 0.099 | 546,309 |
| Expand all after first preparation | 14 | 5,275.77 | 12,492 | 0.422 | 717,006 |

First preparation stores 266/385 primary positions. Reopening adds/changes 119
positions. There are no user pins to explain these initial-placement failures.
Browser screenshots and measurement JSON are retained locally under
`output/playwright/batch14/`; the full user model is not added as a fixture.

## Correction scope

Use one member-selection/container-fit implementation for planning, rendering
and fold measurement. Exclude actually undisplayed contents from expanded bounds;
give collapsed groups stable primary-placement anchors rather than hidden
satellite fallback positions. Keep cross-owned **visible** docking constraints,
but do not freeze collapsed groups for invisible chips. Persist previously
missing initial coordinates, preserving every existing coordinate, pin, ghost,
interface and metadata field. Preserve the existing overall anchor during
packing rather than translating resets to the origin.

Do not change equations, docking destinations, source ownership, internal stock
and flow arrangements, Focus, styling or causal-link presentation. Do not
introduce a new graph engine, hidden pin creation or render-triggered reflow.

## Implemented corrections

- `subModelCollisions.js:refitSubModelContainers` is shared by the planner,
  canvas and fold previews. Expanded bounds use displayed primary members,
  fixed chip dimensions and required padding/header space. Ghost instances
  remain excluded. Filtered-empty containers keep their own anchor and chrome.
- `satellites.js:applySatelliteDocking` derives docking consistently even when
  a consumer is collapsed, retaining the chip's hidden state and its original
  primary anchor in render-only node data. Ownership and docking destinations
  are unchanged. Collapsed anchors use primary placements, not hidden chips.
- `subModelCollisions.js:fixedSubModels` retains all real pin constraints but
  treats cross-owned docking as fixed only when the chip is actually displayed.
- `initialSubModelLayout.js:balanceInitialSubModels` completes missing primary
  positions on the first preparation and uses the existing bounds as its packing
  origin. Group translations preserve internal arrangements; saved partial
  layouts still follow the existing protected backfill path.
- `fixedObstacles.js:nearestClearBox` steps 0.000001 canvas units beyond contact.
  Fractional coordinates could previously round a candidate into the same
  blocker, exhaust the bounded search and leave movable overlaps. A minimal
  regression reproduces this with `-131.39 + 83.39 + 48 > 0`.
- `VisualDesigner.jsx:handleSDAwareLayout` passes the actual container anchor
  member IDs through `layoutPipeline.js` to `laneLayout.js`. This preserves
  scoped Tidy's visible top-left after filtering out remote constants; layout
  generation and Tidy/Reset pin-clearing scopes remain unchanged.

No new collision or graph-layout engine, automatic Tidy on folding, automatic
pins/ghosts, schema migration or simulation changes were introduced.

## After measurements and visual assessment

Same input, import options and centre-to-centre edge metric as the baseline.
These rows use unmeasured geometry for an exact comparison; actual wrapped DOM
labels are checked separately below.

| Scenario | Overlapping pairs | Movable conflicts | Width | Height | Aspect | Cross-group edge length |
|---|---:|---:|---:|---:|---:|---:|
| Initial planner | 0 | 0 | 784 | 415 | 1.889 | 63,856 |
| First render | 0 | 0 | 784 | 367 | 2.136 | 63,771 |
| Reopened | 0 | 0 | 784 | 367 | 2.136 | 63,771 |
| Expand Cash, capital & margin only | 0 | 0 | 2,803.5 | 2,020 | 1.388 | 135,477 |
| Expand all, all kinds displayed | 36 | 0 | 3,735.5 | 3,788 | 0.986 | 185,482 |
| Expand all, constants disabled | 0 | 0 | 7,851.42 | 6,894 | 1.139 | 575,095 |
| Expand all, Full filtered to stocks/flows | 0 | 0 | 2,424 | 2,476 | 0.979 | 209,781 |

First preparation now stores **385/385 positions**. Reopening adds/moves **0**;
all previously saved coordinates are identical. The baseline added 119 missing
coordinates on reopening; its existing 266 coordinates were not overwritten.

Chromium, actual `VisualDesigner` with the supplied original model at 1280×720:

- Before: 28 overlapping collapsed pairs, visibly stacked boxes.
- After: 0 collapsed overlaps; 784 × 395.50 measured footprint, aspect 1.982;
  identical saved coordinates and footprint after a fresh remount/reopen.
- Expanding Cash, capital & margin: 0 overlaps. Undo restores the graph exactly;
  Redo restores the expanded graph exactly.
- Expanding all with constants disabled: 0 measured overlaps; approximately
  7,851.42 × 6,894 canvas units. All kinds enabled reproduces 36 overlaps.
- Screenshots were visually inspected for the collapsed overview, individual
  expansion and expanded filtered view. The latter fits visible contents rather
  than the hidden constants. Internal variable lanes remain spread out in some
  groups; this batch does not repack their stock/flow internals.

Evidence is local under `output/playwright/batch14/`: before/after screenshots,
`measurements-before.json`, `measurements-current.json`, and browser scripts.
The browser harness mounts the real component with the app's real import/history
hooks; it does not exercise authenticated server persistence. The baseline
`before-reopened.png` did not remount and is **not** evidence of true reopening;
baseline reopening figures above come from a fresh graph build. Transient React
Flow missing-handle warnings occurred during fold transitions; edge routing was
not changed or certified by this geometry check.

## Remaining ownership limitation and separate decision

**The all-expanded, all-kinds view is not fully repaired.** Eighteen visible
cross-owned docking relationships constrain nine groups. A constant owned by A
is displayed inside B's padding beside its consumer. A's container must still
enclose that visible member. Moving either group rigidly cannot separate those
two containers under the existing ownership/docking rules. Some large empty
regions are therefore legitimate extents of remote visible members.

The compact overview makes these fixed conflicts denser: all-expanded overlap
pairs rise from 14 to 36, despite lower height and edge length. This is a real
tradeoff, not evidence that shorter connections alone make the expanded view
better. Every remaining pair is fixed-to-fixed; movable conflicts are zero.
The existing Health overlap diagnostic exposes them. Pins are not moved or
silently removed to claim success.

A separate design decision should specify whether a cross-owned chip belongs
to its consumer's **visual** container while retaining its model ownership, or
whether cross-owned constants should cease docking. Both change the current
docking/ownership contract and are deliberately outside this PR. Until that
decision, inspect one sub-model at a time or filter constants when expanding
all. Saved models are not automatically repacked on opening; Reset all remains
the explicit way to request balanced placement.

## Files and validation

Seven implementation files: `VisualDesigner.jsx`, `subModelCollisions.js`,
`satellites.js`, `initialSubModelLayout.js`, `fixedObstacles.js`, `laneLayout.js`
and `layoutPipeline.js`, all under `src/ui/visual-designer/`.

Focused tests: `subModelGeometry.test.js`, `initialSubModelLayout.test.js`,
`supplierLayoutGeometry.test.jsx`, `fixedObstacles.test.js`,
`subModelCollisions.test.jsx`, `prepareNewModelJson.test.js` under `tests/ui/`.
The new `tests/fixtures/supplier-layout-topology.json` retains the supplied
model's 385-variable/11-group/648-link topology and 119 satellite classifications,
with generic names, values and formulas; business content is not committed.
It is a layout fixture, not a valid simulation reference.

Validation: **409 tests passing across 24 relevant files** (core geometry,
pinning, ghosts, imports, lane layout, commands, separate Full/Stocks & flows
maps, saved views, interfaces, history and persistence). The existing tests
cover fixed conflicts, preservation of pins/manual coordinates, ghosts/ports,
rigid stock-flow offsets and fold cycles. New representative tests check
determinism, planning/render anchor agreement, first-save stability and movable
collision resolution with all kinds, constants disabled and stock/flow filters.
Production build succeeds; Vite reports the existing large-chunk warning.
