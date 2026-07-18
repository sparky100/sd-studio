# ADR-010 — Run-Time Canvas Replay (Scrub, Not Live Streaming)

**Status:** Accepted
**Date:** July 2026

## Context

The Visual Designer canvas never reflects simulation state — running a
model produces a chart, but the diagram itself stays static. Seeing values
animate across the stock-flow structure as time advances is a common
professional-tool feature (Stella's model animation is the closest
reference point).

## Decision

**Scrub-after-completion, not live streaming, is the MVP.** `worker.js`
already has a half-built `RUN_ANIMATED` message type that today just runs
to completion and posts the same final result as `RUN` — true live
streaming would mean re-architecting the worker to post partial state
mid-run, a real engine change for comparatively modest UX benefit over
scrubbing a result that's already fully computed. Scrubbing reuses the
existing engine/worker/result pipeline with **zero engine changes** — the
entire feature is UI-only, reading a `result` that already exists.
`RUN_ANIMATED` is left as-is, a documented future home for true live
streaming if it's ever justified, not completed now.

**Lives in `ExecuteShell.jsx` as a new "Replay" tab**, not bolted onto the
main Design-tab canvas. `ExecuteShell` already lifts the last completed
`result` (added for the Sensitivity/Scenario/AI-Insights wiring); a new
tab there renders `VisualDesigner` alongside a `TimeScrubber` and passes
`simulationResult`/`scrubIndex` down as optional props. `onChange` is
threaded through from `ModelDetail.jsx` the same as the Design tab, so
editing still works identically from Replay — no separate read-only mode
to build and maintain.

**Value badges, not full re-coloring.** Stock/Flow/Auxiliary node
components gain a small additive badge showing the current scrubbed value
when `data.scrubValue` is present — a minimal render branch, not a redesign
of the node visuals. Subscripted (array) outputs are skipped for the badge
in this pass (showing a whole per-element array compactly on one node is a
separate design problem) rather than attempting a partial/confusing
summary.

## Consequences

**Good:**
- Zero engine risk — this is a pure UI feature reading data the engine
  already produced; nothing in `src/engine/` changes.
- Reuses `ExecuteShell`'s existing lifted-result state rather than
  introducing a second place that tracks "the last run."

**Trade-offs:**
- No true live/animated streaming during a run — only after it completes.
  `RUN_ANIMATED` remains a stub for that future work.
- No value badge for subscripted (array) outputs in this pass.
- Scrubbing an very long run (many recorded steps) has no windowing/
  performance optimization — acceptable at typical SD model step counts.
