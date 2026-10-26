# UI refinements — plan and acceptance checks

Base: freshly cloned origin/main, e433910281d7f7f8c1b7e986f559513c6cdf22ba.
Scope: the nine refinements agreed in this conversation. No model data,
formula semantics, database migrations or production deployment changes.

1. View menu: remove the duplicated Views list. Put Show all and Only beside
   sub-model visibility controls; retain Full / Stocks & flows and folding.
2. Define filters: independent text and sub-model filters per object tab;
   always expose the filter (including one table function), clear action,
   matching count; never auto-expand matching cards. Removing automatic
   detail rendering also avoids parsing every matching formula per keystroke.
3. Layout: shared page-width tokens (wide workspace, readable prose), common
   responsive gutters. Run analytical views use the available width; Define
   uses a wider bounded editor. Keep prose readable without narrowing charts.
4. Inspector: use shared icons at a consistent size; keep Focus / Rename /
   More, with Duplicate / Delete in the existing More menu. Retain Close only
   where it dismisses a mobile overlay; desktop selection remains clearable
   through the canvas. Preserve fallback actions where More is unavailable.
5. Edit: remove Show on canvas actions from the Edit table, including mobile.
6. Mobile: preserve existing drawers and canvas gestures; wrap action rows,
   constrain fields and popovers, allow local table scrolling and avoid page
   overflow. Verify narrow and wide viewport layouts.
7. Ask: acknowledge immediately; prepare context in a dedicated worker;
   stream responses, offer cancel/retry and longer-wait status, catch context
   failures. Bound prompt context with explicit omission notices, share loop
   analysis within a context build, and remove conflicting number rules.
   Measure context and prompt sizes on the repository's large-model fixture.
8. Table Functions: visible independent filter, including a single function.
9. Table Functions: read-only graph in expanded cards alongside numeric
   editing, exact simulator interpolation, axis labels/units, endpoint
   behaviour, selected array-element curves, responsive sizing.

Validation: targeted UI and engine regressions for visibility, filtering,
Ask lifecycle and prompt grounding, graph interpolation; production build;
full engine/UI suites where feasible. Review git diff for unintended edits.
Record actual results and limitations here after implementation.

## Implementation decisions

- Existing loop detection on latest main already caches by model structure;
  repeated calls do not imply repeated full searches. Explanation context now
  explicitly passes one result through summary and focused explanation too.
- Ask uses a dedicated, cancellable context worker and existing SSE client.
  A no-Worker fallback yields once before preparation. Requests show the
  question immediately, preserve it on failure/cancel, and offer Retry.
- Ask-only limits: depth 3 / 100 derivation nodes, 12 loops, scoped backing,
  explicit omission notes and a final context-length ceiling. Complete
  inspector/export explanations retain their previous defaults. No ranking
  by importance is inferred from the order of a limited loop list.
- Desktop inspector Close merely deselected the variable without recovering
  panel width, so it is removed there. The mobile sheet keeps Close. Existing
  More already offers Duplicate and Delete; standalone inspector consumers
  without More retain those actions.
- Table graphs are read-only. Numeric editing and the existing graphical
  editing flow remain available. Arrayed tables show the chosen curve and
  fall back to base values in the same way as the engine.
- Layout rule: analytical Run content fills the workspace with responsive
  gutters; Define uses a 1200px editor limit; Ask and reading-focused Design
  content use the shared 900px prose limit. Existing canvas/table scroll
  owners and mobile drawers are retained.

## Validation so far

- Targeted feature tests: 70 passed; follow-up affected tests: 212 passed.
- Initial full suite: 4,388 passed; 3 obsolete assertions failed for removed
  Edit canvas actions / old fixed-width chart. Updated those assertions.
- Real Chromium checks with the large UK power fixture at 1920px and 375px:
  filters leave cards collapsed; scalar graph appears on expansion; body
  width equals viewport width; no uncaught browser errors.
- Local large-model context preparation: general loop question ~21ms / 10,865
  prompt characters; focused variable question ~7ms / 8,487 characters.
  These exclude network/provider latency. Live AI output is not exercised
  because this workspace has no application session/provider credentials.
- Production build succeeds (existing large-bundle warning remains).

## Final verification

`npm test -- --maxWorkers=2`: **305 files / 4,394 tests passed**.
`npm run build`: passed, including the dedicated context worker.
`git diff --check`: passed. Additional worker cancellation/error and graph
regressions pass. No production deployment or main-branch merge performed.
