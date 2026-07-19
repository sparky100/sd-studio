# ADR-014: Replay lives on the Draw canvas, not a separate tab

**Status:** Accepted
**Date:** 2026-07-19

## Context

ADR-010 put run-time canvas replay (scrub bar, value badges, and — added
shortly after in the same feature batch — sparklines) behind a dedicated
"Replay" sub-tab inside `ExecuteShell.jsx` (Design → Run tab → Replay
sub-tab), explicitly choosing *not* to bolt it onto the main Design-tab
canvas.

In practice this made the feature nearly undiscoverable. A user testing it
directly reported not being able to find the sparkline toggle or the
play/pause/speed controls at all, and once shown the exact click path
(Run tab → click Run → switch to Replay sub-tab → tick a hidden checkbox),
said plainly: *"what I expected to see is sparklines next to nodes on the
drawn canvas"* — i.e. the canvas they were already looking at while
designing the model, not a separate tab three clicks deep that duplicates
the same `VisualDesigner` component.

## Decision

**Replay renders directly on the Draw canvas.** `ModelDetail.jsx` now owns
the shared replay state (`simulationResult`, `scrubIndex`, `playing`,
`showSparklines`) instead of `ExecuteShell.jsx` owning a separate copy of
it. The Draw tab's `VisualDesigner` instance receives `simulationResult`/
`scrubIndex`/`showSparklines` as props, and a `TimeScrubber` renders
directly below the canvas whenever a completed result exists — no tab
switch required. `ExecuteShell.jsx` still owns the `Run` sub-tab (where a
run is actually kicked off) but reports its result up to `ModelDetail` via
an `onResult` prop instead of keeping its own `lastResult` state.

**The separate "Replay" sub-tab is removed**, not kept as a redundant
second copy — `ExecuteShell.jsx`'s `TABS` drops to Run / Sensitivity /
Scenarios / AI Insights. Keeping both would mean two places that can drift
out of sync (e.g. scrubbing one doesn't move the other) for no benefit,
since the Draw canvas is a strict superset of what the Replay tab offered
(same `VisualDesigner`, same `TimeScrubber`, plus the ability to edit the
model in the same view).

**Sparklines are computed only when shown.** While relocating the toggle,
`VisualDesigner.jsx`'s trailing-window computation (`computeScrubHistory`)
was changed to skip entirely when `showSparklines` is off, rather than
always computing it and only hiding the render — a small, free efficiency
fix bundled into the same change since the code was already being touched.

## Consequences

- `AIInsightsPanel` (still inside `ExecuteShell`) reads `simulationResult`
  from `ModelDetail` via props instead of `ExecuteShell`'s own state — no
  behavior change, just where the state lives.
- Any future addition to replay (e.g. per-node click-to-expand table/chart,
  raised as a follow-up in the same feedback round) should extend the Draw
  canvas directly, not reintroduce a separate tab.
- `docs/decisions/ADR-010-canvas-replay.md`'s "Lives in `ExecuteShell.jsx`
  as a new 'Replay' tab, not bolted onto the main Design-tab canvas" framing
  is superseded by this ADR. ADR-010's other decisions (scrub-after-
  completion rather than live streaming, value badges rather than full
  re-coloring) still stand unchanged.
