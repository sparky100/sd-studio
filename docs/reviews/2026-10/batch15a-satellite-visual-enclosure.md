# Batch 15A — satellite visual enclosure

Base: merged Batch 14, `main` at `594fa43` (PR #311). Reviewed the Batch 15
investigation before implementation. Principal validation input: the supplied
385-variable UK electricity supplier model, 11 sub-models, 119 satellites,
including 18 cross-owned satellites. The original example JSON is unchanged and
is not committed; the existing anonymised supplier topology remains the test fixture.

## Confirmed root causes and implemented design

`applySatelliteDocking` displays a constant beside its sole equation consumer,
but `refitSubModelContainers` previously included it in its logical owner's
expanded bounds. A foreign chip made that box reach into another sub-model.
`fixedSubModels` then froze both groups even without pins, leaving 36 overlap
pairs in the all-expanded supplier model. Kind and individual-element filters
were applied after docking, so they could hide the consumer while leaving its
chip visible.

`satellites.js:visualHostId(node, nodeById)` is the single derived enclosure
calculation. Ordinary primaries use their logical sub-model; docked constants
use their consumer's sub-model, including the unassigned region. Explicit ghosts
retain their existing behaviour. This helper does not overwrite `subModelId` or
persist any host metadata.

The shared fitter uses logical members for collapsed/fallback anchors and visual
members for expanded bounds. Fold previews, collision rectangles, initial
layout and Reset packing consequently see the same enclosure. Unassigned chip
rows also reserve space during packing and fold repair, without coupling the
logical owner to the unassigned consumer. Stale full-node measurements do not
override a chip's fixed 64 × 22 footprint.

Unpinned cross-owned chips no longer freeze two groups. An existing pin still
protects its logical group; a pinned satellite additionally protects its consumer
group, including when hidden or filtered. No pins are added or cleared by these
geometry operations. Actual fixed conflicts remain detectable by the existing
Health diagnostics.

Docking now receives the active kind and individual-element filters. A filtered
consumer hides its chip. Existing logical-owner and consumer group collapse/hide
conditions remain: this is enclosure, not full visual reparenting. The classifier,
logical port routing, member counts and relationship classification are unchanged.

## Files changed

Four implementation files under `src/ui/visual-designer/`:

- `satellites.js`: derived visual host; consumer filter propagation.
- `subModelCollisions.js`: logical anchors versus displayed enclosure; real pin
  protection instead of unconditional cross-docking constraints.
- `initialSubModelLayout.js`: matching docking visibility and unassigned row
  extents; retain conservative pinned unassigned-consumer protection.
- `VisualDesigner.jsx`: pass existing filters through docking and fold previews;
  reserve unassigned displayed chip footprints during collision repair.

Seven existing UI test files were extended: `satellites.test.js`,
`subModelGeometry.test.js`, `subModelCollisions.test.jsx`,
`initialSubModelLayout.test.js`, `supplierLayoutGeometry.test.jsx`,
`VisualDesignerLayoutPersistence.test.jsx` and
`VisualDesignerSatellitesAndPinning.test.jsx`. This report is the only additional
tracked file. No dependency, schema, engine, Focus or Stocks & flows packing change.

## Geometry comparison

Same original input and aspect target 1.5. Default-shape geometry, canvas units:

| Scenario | Overlaps before → after | Fixed groups before → after | Footprint before → after |
|---|---:|---:|---|
| Initial collapsed overview | 0 → 0 | 0 → 0 | 784 × 367 → 784 × 367 |
| Reopen collapsed overview | 0 → 0 | 0 → 0 | 784 × 367 → 784 × 367 |
| All 11 expanded; every variable kind visible | **36 → 0** | **9 → 0** | 3,735.50 × 3,788 → 8,854.11 × 8,034 |
| Single Cash, capital & margin expansion | 0 → 0 | 0 → 0 | 2,803.50 × 2,020 → 2,803.50 × 2,020 |

In the unpinned all-expanded case, fixed conflicts are **36 → 0** and movable
conflicts **0 → 0**. This is zero overlaps overall, not merely zero movable
conflicts. The new aspect is 1.102, versus 0.986 previously. Inter-group causal
centre distances increase from 185,482 to 638,974 because groups now actually
separate; the previous smaller footprint/shorter distance involved overlapping
containers. No new optimisation or global Tidy was added to expansion.

For illustration, in the measured browser all-expanded case, Scenarios &
levers changes from approximately **1,817.50 × 1,056 to 1,484 × 152**, while
Customers grows from **1,413.44 × 1,020 to 1,469.44 × 1,020** to enclose its
foreign chip row correctly. The
logical parameter container no longer needs to reach down to foreign consumers.
The regression asserts containment of every displayed satellite in its visual
host rather than accepting a smaller box that cuts out legitimate visible content.

## Movement, pins and persistence

- Consumer movement changes the derived chip position while retaining the
  constant's saved independent anchor. Logical-owner movement translates that
  anchor with its original group, without pulling the displayed chip away from
  the consumer. Adding a second consumer undocks the constant at that saved
  anchor, with the same variable ID and ownership.
- Group collision movement retains rigid logical-member offsets, including
  stored satellite anchors. Ghosts retain their existing rule: an explicit
  logical group translation carries its unpinned ghost instances by the same
  offset; their IDs, source references and metadata are preserved. Legacy flow
  ghost records remain stored, with their existing rendering compatibility.
- A pinned foreign satellite keeps both relevant groups fixed during automatic
  collision movement, retains its pin ID and leaves the resulting genuine
  conflict reported. Independent Full and structure coordinates/pins survive.
- All 385 initial positions are still saved on first preparation; reopening
  adds/moves **zero**. Saved and partially populated maps retain their existing
  entries. Rendering/filtering changes produce no model write or automatic pack.
- Browser all-expansion moves 363 primary coordinates through permitted group
  translations, with **zero unexpected internal relative-coordinate changes**.
  All model rows, relationships and logical memberships remain identical.
  Undo and Redo each restore the exact graph snapshot in one history step.

## Tests and production build

The combined regression run passed **471 tests in 30 files**, covering both
interface engine files and the relevant UI/Focus suites. A subsequent pin review
added one regression for a pinned unassigned consumer's chip row. Final targeted
verification passed **65 tests in five files**, including that regression and
the supplier, geometry, collision and pinning cases: **472 distinct tests**
passed across these runs.
The production build succeeds with the existing Vite large-chunk warning.

The complete run used `--maxWorkers=2 --testTimeout=20000`. Earlier simultaneous
browser/test runs exceeded the default five-second timeout in Reset and several
Focus cases; no assertions were relaxed or tests skipped. The combined suite
passed after previews were closed and with the bounded timeout allowance.

Coverage includes zero/one/multiple consumers, repeated and per-element references,
cross-owned and unassigned consumers, docking/undocking, both logical collapse
gates, hidden groups/Only views, kind and per-element filters, saved views,
conservative pins, group drags, ghosts, partial coordinates, reopening and history.
Existing interface/port and Focus graph/navigation/viewport tests are included.

## Rendered inspection

Chromium checks used the actual component with the original model, against an
isolated archive of merged main. All six required before/after screenshots were
captured and inspected: collapsed, one expanded, all expanded, mixed folds,
constants disabled, and a cross-owned chip beside its consumer.

After: all-expanded **0 measured overlaps**, footprint approximately
8,854.11 × 8,034; mixed Scenarios & levers / Customers / Wholesale market
expansion **0**, approximately 2,371.94 × 2,477. The collapsed measured footprint
is unchanged at approximately 784 × 395.50. Single expansion has zero overlaps.
Disabling constants after all-expansion keeps zero overlaps and changes only
displayed bounds, not saved positions. Browser model-row and relative-offset
checks passed in all six scenarios.

| Rendered operation | Overlaps before → after | Footprint before → after |
|---|---:|---|
| All expanded | 36 → 0 | 3,735.50 × 3,788 → 8,854.11 × 8,034 |
| Mixed (three groups expanded) | 3 → 0 | 2,316 × 1,333.25 → 2,371.94 × 2,477 |
| Expand all, then disable constants | 31 → 0 | 3,735.50 × 3,624 → 8,204.40 × 7,872 |

The filtered row deliberately changes the filter **after expansion**. It does
not request a new layout; previously frozen, overlapping baseline groups remain
in place. Disabling constants before expansion is a different operation and
already allowed the earlier collision resolver to move those groups.

Evidence and executable diagnostics are local under `output/playwright/batch15a/`:
`before-*.png`, `after-*.png`, `visual.js`, `before-unmeasured.json`,
`measurements-current.json` and `audit-after.mjs`. The full example and archive
are validation artifacts only. This harness tests saved JSON/remount behaviour,
not authenticated server persistence.

## Remaining limitations

- Existing pinned groups can still overlap. A pinned foreign satellite is
  intentionally conservative until satellite pin semantics are separately approved.
- Saved manual positions are not silently repacked on opening. Bounds reflect
  visual enclosure immediately; existing fold/Tidy/Reset actions perform repair.
- The separated expanded diagram occupies more space; internal lanes, edge
  crossings and minimum-zoom behaviour remain unchanged. Some large diagrams
  require panning at minimum zoom. Focus remains the concentrated exploration view.
- Existing React Flow missing-handle warnings occur during fold transitions in
  both the main baseline and this branch; edge-routing changes are outside this batch.
- Stocks & flows retains its current separate positions and vertical packing.
  Its two-dimensional placement remains Batch 15B.

Do not merge automatically.
