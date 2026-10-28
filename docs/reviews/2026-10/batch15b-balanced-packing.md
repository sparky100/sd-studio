# Batch 15B — balanced diagram packing

Base: `main` at `6128d06`, including merged Batch 15A (PR #313). The Batch 15
investigation and current implementation were reviewed before changes. The
original 385-variable UK electricity supplier model is the principal visual case;
the existing anonymised supplier topology is the committed regression fixture.
The original JSON is unchanged and is not included in this PR.

## Root causes and smallest implementation

- Stocks & flows used `computeStructureLaneLayout` → `computeSDAwareLayout` →
  `stackLanesVertically` for both its first seed/read-only fallback and explicit
  Tidy. Group ordering changed, but the group footprints never entered the
  existing two-dimensional packing stage.
- Full's whole-diagram Tidy also stopped after that lane stage. The existing
  `balanceInitialSubModels` stage was enabled for new Full layouts and explicit
  whole-diagram Reset only.
- Saved structure maps already had a conservative protection rule: any existing
  entry prevents reseeding, including partial maps. Scoped/hidden-group Tidy
  already works in place. Those protections and scopes remain.

Two implementation files changed:

1. `src/ui/visual-designer/initialSubModelLayout.js` adds the pure
   `balanceStructureSubModels` adapter and `computeBalancedStructureLayout`
   composition. A derived structure-only model supplies stock/flow coordinates,
   `structurePinnedIds`, stock/flow causal links and pipes, and the appropriate
   group footprints to the existing packer. Full ghosts and other kinds are not
   structure obstacles; their stored records remain untouched. The adapter is
   never persisted, and returns stock/flow coordinates only.
2. `src/ui/visual-designer/VisualDesigner.jsx` uses the shared composition for
   first structure seed/fallback and whole structure Tidy. Whole Full Tidy now
   uses the existing packing stage after lane layout, just as Reset does.
   Scoped and hidden-group commands retain their in-place paths.

No new layout engine, dependency, schema, simulation, equation, membership,
satellite-classification, visual-host or edge-routing changes. Focus is unchanged.

## Stability, pins and operation boundaries

Packing itself only translates whole groups; the preceding explicit Tidy still
uses the existing internal stock/flow algorithm. First seeding and read-only
fallback use the same deterministic calculation, with the stable default aspect
when dimensions are unavailable. Explicit Tidy uses the available canvas aspect.

The packer accepts the pre-Tidy positions solely as calculation context. It keeps
the previous visible anchor for mixed folds, whose expanded/collapsed padding
differs, and rebases the independent satellite anchors that the lane engine omits
before applying each new group translation. This prevents an integration-induced
repeat-Tidy offset from accumulating in saved coordinates. Nothing is persisted
as a layout stamp or new metadata field.

Whole Full Tidy treats genuinely pinned groups as fixed during both the existing
lane stage and packing. Temporary constraints protect their other members too,
without adding saved pin IDs. This also keeps repeated obstacle repair stable.
Unassigned pins, ghost placements and Batch 15A's conservative pinned-satellite
constraints remain respected. Explicit scoped Tidy remains the way to reset one
group's primary positions/pins; whole Reset retains its existing clear-primary-pin
scope. Existing genuine fixed conflicts remain reported rather than moved.

**Tidy stocks & flows still resets the shown stock/flow positions and pins**, as
it did before this batch. It does not clear Full pins. Scoped structure Tidy
only resets that group; hidden groups retain their coordinates and pins.

Flattened views use expanded virtual group footprints because their members are
displayed, while keeping the saved fold flags unchanged. The same flatten option
flows through first-seed/first-drag helpers so those paths agree.

No packing is added to opening an already-positioned model, view switching,
resizing or saving/reopening. Existing complete/partial structure maps are retained;
individual missing structure entries keep the existing Full-position fallback.
Full and Stocks & flows still write their separate coordinate and pin maps.

## Geometry and visual evidence

Measured in Chromium at 1280 × 720 using the actual canvas and View/Layout menus,
with a separate archive of merged main for the baseline. Mixed means Customers,
Cash, capital & margin and Hedging & collateral expanded. Structure cases show
eight groups because the other three contain no stocks/flows. Mixed/all-expanded
cases use explicit whole-diagram Tidy after setting their folds; collapsed
structure is the first automatic seed.

Container overlaps are **zero in all six before and after cases**; the
correction is balanced space use rather than hiding overlaps. In the screenshot
pass the container footprints changed as follows (canvas units):

| Scenario | Container width × height before → after | Aspect before → after |
|---|---|---|
| Stocks & flows, collapsed | 160 × 3,640.51 → 576 × 378.50 | .044 → 1.522 |
| Stocks & flows, mixed | 564 × 3,641.50 → 1,592 × 1,073 | .155 → 1.484 |
| Stocks & flows, all expanded | 992 × 3,831 → 2,216 × 1,642 | .259 → 1.350 |
| Full Tidy, collapsed | 709.84 × 11,586.50 → 576 × 499.25 | .061 → 1.154 |
| Full Tidy, mixed | 2,009.50 × 11,587.50 → 4,080.94 × 3,184.25 | .173 → 1.282 |
| Full Tidy, all expanded | 2,249.92 × 12,453 → 7,121.87 × 5,052 | .181 → 1.410 |

The collapsed Full overview before Tidy was already balanced (Batch 14/15A);
this change prevents Tidy from replacing it with the very tall stack. Screenshots
include that pre-action overview as well as each after-Tidy case.

The full visible-node bounds, including the unassigned table function and cloud
nodes rather than only the containers, were also measured in the same scenarios:

| Scenario | Overall width × height before → after | Overall aspect before → after |
|---|---|---|
| Stocks & flows, collapsed | 160 × 3,640.51 → 576 × 378.50 | .044 → 1.522 |
| Stocks & flows, mixed | 644 × 3,641.50 → 1,632 × 1,073 | .177 → 1.521 |
| Stocks & flows, all expanded | 1,072 × 3,831 → 2,296 × 1,642 | .280 → 1.398 |
| Full Tidy, collapsed | 709.84 × 12,538 → 700 × 499.25 | .057 → 1.402 |
| Full Tidy, mixed | 2,035.50 × 12,539 → 4,244.94 × 3,184.25 | .162 → 1.333 |
| Full Tidy, all expanded | 2,251.92 × 12,577 → 7,161.86 × 5,175.99 | .179 → 1.384 |

The new branch's Full container overview immediately before pressing Tidy was
approximately 784 × 395.50; afterwards it remains compact at 576 × 499.25,
rather than stretching into the baseline's 11,586.50-unit container column.

All six browser scenarios preserved the inactive coordinate map, original pin
records and all model rows. Repeated Tidy remained stable within 0.000001 canvas
units; switching away/back preserved the seeded structure map exactly. The
visual model has no pins; separate regression cases verify actual pinned groups,
partial/saved maps, remounts and Undo/Redo.

Screenshots were inspected for compactness, containment and spacing. Stocks &
flows now reads as multiple rows/columns rather than a thin column; Full mixed
and expanded views use two dimensions. No container clipping or new routing
defect was identified. Existing toolbar/minimap overlays can cover part of a
fitted view, and dense expanded labels still require zoom/pan. Shelf rows retain
some whitespace beside differently sized groups; internal node placement and
general connection crossings were deliberately not redesigned.

Evidence remains local under `output/playwright/batch15b/`: `before-*.png`,
`after-*.png`, `visual.js`, `browser-measurements.json`, `measure.mjs` and
`measurements.json`. This is an
actual-component/history harness, not an authenticated server-persistence test.
Existing transient React Flow missing-handle warnings occurred during folding in
both baseline and branch; the batch does not alter that routing machinery.

## Tests and build

Extended three existing test files:

- `tests/ui/initialSubModelLayout.test.js`: 2/8/24 groups, rigid stock/flow
  offsets, separate maps/pins, ignored Full-only objects and no input mutation.
- `tests/ui/supplierLayoutGeometry.test.jsx`: large-model collapsed, mixed and
  expanded cases in both views; balanced aspect, no overlaps, repeat-Tidy
  stability, independent maps and unchanged model rows.
- `tests/ui/subModelCollisions.test.jsx`: real toolbar actions, protected pinned
  groups, existing structure-Tidy pin reset, exact Undo/Redo, repeat Tidy,
  remount preservation and flattened views without rewriting fold states.

Final verification: **32 test files / 536 tests pass**, including existing
scoped/hidden Tidy, saved views, interface/ports, ghost policy, satellite visual
enclosure, persistence and Focus regressions. The targeted Vitest run used
`--maxWorkers=2 --testTimeout=20000`; its JSON and console results remain local
under `output/playwright/batch15b/final-tests.*`.

`npm run build` succeeds. Vite reports its existing large-chunk advisory; no
dependency or bundle configuration change is included. `git diff --check` passes.

## Remaining limits

- Pinned constraints may prevent a compact arrangement; no pin is silently
  cleared to meet an aspect target. Genuine fixed conflicts remain reportable.
- Previously saved tall layouts stay as saved until an explicit Tidy/Reset.
- Scoped/hidden-group Tidy stays local, and folding uses existing local collision
  repair; neither is silently converted into full-diagram packing.
- Revealing hidden content can change displayed bounds; there is no continuous
  reflow. Headless first seeding uses a stable default aspect, not a resize loop.
- This is deterministic shelf packing with existing scoring/repair, not a new
  optimiser for every whitespace or connection-crossing pattern. Focus retains
  its separate role in exploring distant relationships.

Do not merge automatically.
