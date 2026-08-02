# ADR-020: Two-parameter sensitivity sweep with a heatmap view

**Status:** Accepted
**Date:** 2026-08-02

## Context

`SensitivityPanel.jsx` only swept a single constant/stock-initial across a
range, overlaying the output response as one line per value. This can't show
interaction effects between two inputs — two separate 1D sweeps don't reveal
how an output responds to two parameters varying *together*. Users asked to
extend the sweep to two parameters.

The engine layer required no changes: `applyOverrides(modelJson, overrides)`
already accepts an arbitrary `{[variableId]: number}` map, and
`runBatch(runs, onProgress)` is already just "N independent runs, in order" —
both are called generically from `useBatchSimulation.js` and
`src/engine/worker.js`. A 2D sweep is purely "build more run objects with a
2-key overrides map" at the UI layer.

No heatmap/grid visualization existed anywhere in the repo, and the only
chart library present (Recharts) has no heatmap primitive, so the grid view
is a hand-built HTML table rather than a new `ResultsChart` mode.

## Decision

- **Opt-in, default off.** A "sweep a second parameter" checkbox (hidden
  entirely when the model has fewer than 2 sweepable variables) gates the
  new controls. Single-parameter behavior and the `onResults` payload shape
  are unchanged unless the user opts in — additive fields only
  (`parameterBName`, `minB`, `maxB`) — so `AIInsightsPanel` and
  `buildSensitivityPrompt` stay backward compatible.

- **Step cap: `MAX_STEPS_2D = 6` per axis** (vs. today's 10 for a single
  sweep), bounding total runs to ≤36. `runBatch` executes strictly
  sequentially in a Web Worker with no existing run-count guard; a 6×6 grid
  keeps runtime reasonable and keeps the heatmap legible on screen. The run
  count (`stepsA × stepsB`) is previewed next to the Run button in both
  modes.

- **Sequential, not diverging, color scale.** Heatmap cells are shaded via
  `lerpColor(theme.surfaceAlt, theme.accent, normalizedValue)`
  (`src/ui/shared/tokens.js`), ramping from the theme's surface color to its
  accent color. These are absolute output values with no inherent
  zero/baseline to diverge around, so a single sequential ramp is correct;
  a diverging red/white/green scale would misleadingly imply a meaningful
  center point. Because both ramp endpoints come from the live theme object,
  shading is correct across all three palettes (dark/light/high-contrast)
  with no hardcoded hex values in the component.

- **Snapshot the run's dimensions, don't reshape from live state.** Reshaping
  the flat `results` array into a 2D grid requires knowing the exact
  `stepsA`/`stepsB` (and axis values) that produced it. Reading live
  `steps`/`stepsB` input state at render time would misindex the array if
  the user edits an input after running but before re-running — silently
  showing wrong values in wrong cells. `handleRun`'s 2D branch snapshots
  `gridDims = { stepsA, stepsB, valuesA, valuesB, paramAName, paramBName }`
  from the values actually used to build the runs; the heatmap renders from
  `gridDims`, not from live input state, and `handleRun`'s 1D branch clears
  `gridDims` back to `null`.

- **Heatmap is additive, not a replacement.** The existing overlay chart and
  per-run table keep working unchanged in 2D mode (more entries, combined
  `"paramA=x, paramB=y"` labels) — no `ResultsChart` changes were needed.

- **Responsive layout.** The heatmap table follows the same convention as
  the existing per-run results table: wrapped in `overflowX: auto` with a
  fixed per-cell `minWidth`, so a 6×6 grid scrolls horizontally on narrow
  screens instead of squishing illegibly, rather than introducing a new
  breakpoint-driven layout primitive.

## Consequences

- New pure helpers in `src/ui/execute/SensitivityPanel.jsx`: `build2DRuns`,
  `HEATMAP_STATS`, `buildHeatmapGrid`, `gridValueRange`, `heatmapCellColor`,
  and the `MAX_STEPS_2D` constant — unit-tested in
  `tests/ui/SensitivityPanel.test.js` alongside the existing `linspace`/
  `buildOverlayChartData` tests.
- `AIInsightsPanel.jsx`'s Sensitivity summary line and
  `src/llm/prompts.js`'s `buildSensitivityPrompt` mention the second
  parameter when present.
- If a future "delta vs. baseline" heatmap is wanted, a diverging color
  scale (e.g. `theme.danger`/`theme.success` endpoints) would be the right
  choice *then* — not for this absolute-value view.
