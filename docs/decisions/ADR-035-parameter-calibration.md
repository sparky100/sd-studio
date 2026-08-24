# ADR-035: Parameter Calibration

**Status:** Accepted
**Date:** August 2026

## Context

FN-12 (August 2026 review, Phase 4): the model already has everything needed
to know *how well* a run fits empirical data (`compareEmpiricalData`) and
everything needed to *build* a parameter-swept variant
(`applyOverrides`/`listOverridableVariables`, 3I) — but nothing searches
parameter space to improve the fit. For the target user, with empirical
`dataPoints` already attached to evidence records (ADR-018), "fit these
parameters to this data" is the obvious next click after seeing a poor fit
on `ModelFitPanel`.

## Decision

### Payoff: weighted mean of per-target normalised RMSE

`compareEmpiricalData`'s own `summary.rmse` averages **raw** RMSE across
targets — wrong as a single scalar to minimise, since a target measured in
thousands (e.g. population) would completely swamp a target measured in
fractions (e.g. an adoption rate) even though both fits matter equally.
`computeCalibrationPayoff` (`calibrate.js`) instead normalises each
target's RMSE by that target's own **observed value range** before
averaging — a target with zero observed spread (degenerate: every data
point identical) falls back to raw RMSE rather than dividing by zero.

### Search: Nelder-Mead simplex, multi-start, bounded by reflection

`nelderMead` is a generic, SD-unaware numeric primitive (any `number[] ->
number` objective) — the standard derivative-free simplex algorithm
(reflection/expansion/contraction/shrink, textbook coefficients), testable
independent of the engine. `calibrateModel` wraps it with the SD-specific
plumbing: each evaluation is `applyOverrides → buildModel → run →
compareEmpiricalData → computeCalibrationPayoff`.

**Bounds** are enforced by *reflecting* an out-of-range coordinate back
into `[min, max]` (repeating for a rare large overshoot, then hard-clamping
as a backstop) rather than a flat clamp — a flat clamp gives the simplex a
zero-gradient plateau outside bounds with nothing to follow back toward the
feasible region; reflection keeps a usable gradient right up to the
boundary. Bounds are **required** at the `calibrateModel` API level (never
guessed internally); the UI panel defaults an unbounded constant to ±10×
its current value (or `[-1, 1]` for a zero-valued constant, since 10× zero
is a zero-width bound), with the constant's own saved `min`/`max` preferred
when set.

**Multi-start**: a handful of restarts (default 3) — the first at the exact
midpoint of each parameter's bounds (deterministic regardless of seed), the
rest jittered via a seeded PRNG (`createPrng`, same reproducibility
guarantee `monteCarlo.js`'s own sampling gives) — since SD payoff surfaces
are typically multimodal and a single simplex run can settle into a local
minimum.

**Evaluation cap**: `maxEvaluations` (UI default 500, split across
restarts) bounds total engine runs. `converged` in the result is honest:
`false` means the budget ran out before the simplex actually settled below
tolerance, not that a poor fit was found — the UI surfaces this explicitly
("did not fully converge") rather than presenting every result as a clean
success.

### Subscripted targets: detected and reported, never silently zero

`compareEmpiricalData`'s `linearInterpolate` assumes a numeric series — a
subscripted (object-valued per-element) target's points fail the
finite-number filter and quietly drop out of `comparisons` with zero
contribution, which would otherwise look exactly like "this target already
fits perfectly." `calibrateModel` detects subscripted targets up front (via
`gatherTargets`, newly exported from `compareData.js` for this) and reports
them separately as `subscriptedTargetsSkipped` — the calibration UI shows
them as an explicit warning, never silently absorbed into the payoff.
Full per-element calibration support is deferred (same array-increment
boundary as ADR-033's other deferrals).

### Worker integration: cooperative cancel, not `terminate()`

Every other worker cancel in this codebase (`useSimulation`,
`useBatchSimulation`) is a hard `worker.terminate()` — fine when there's
nothing worth keeping from an interrupted run. A calibration run is
different: after 200 evaluations, the best point found so far is a
genuinely useful partial result. `useCalibration.js`'s `cancel()` instead
posts a `CANCEL_CALIBRATE` message; the worker's cooperative flag is
checked between evaluations (and inside `nelderMead`'s own loop via
`isCancelled`), and the worker still replies with `CALIBRATE_RESULT`
carrying whatever the best point was at that moment.

### Never auto-applies; no run-record pollution

The UI panel's "Apply best fit to model" button is the **only** path that
writes calibrated values back into the model — through the normal
`onChange` prop, so it flows through the same undo history as every other
model edit. Calibration evaluations themselves are experiments, not run
records: no `sd_runs` row is written per evaluation (500 evaluations would
flood Run History with meaningless intermediate points) — only a real
`▶ Run & Save` afterward, on the model with the applied best fit, produces
a normal engine-version-stamped run record.

## Consequences

- Purely additive — no engine-version bump (an analysis/search layer over
  the existing engine, not a change to simulation semantics).
- New Execute-area tab, "Calibrate", next to Model Fit.
- Tests: `calibrate4D.test.js` (15 — `nelderMead` on known quadratics
  including an honest non-convergence case and a cancel-flag case,
  `computeCalibrationPayoff`'s normalisation on a hand-built mixed-scale
  fixture, and the standard self-recovery test: a synthetic linear model
  whose "observed" data was generated from known parameters, recovered
  from wrong starting guesses within tolerance); `CalibrationPanel.test.jsx`
  (13 — target detection, bounds defaulting, the Run/Apply wiring, and
  every honesty surface: non-convergence, cancellation, subscripted-skip,
  worker error).
