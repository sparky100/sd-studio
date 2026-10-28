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

Implementation results, after measurements and limitations follow validation.
