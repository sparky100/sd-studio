# ADR-032: Uniflow Enforcement & Conservation-Safe Non-Negative Stocks

**Status:** Accepted
**Date:** August 2026

## Context

Two engine semantics were documented or stored but not honoured, both
found by the August 2026 review cycle and resolved as product decisions
D7 and D8 (see `docs/reviews/2026-08/README.md`'s decision register):

- **FN-04 — the `biflow` flag was inert.** The schema and UI store it,
  but `computeNetRates` applied every flow value signed: a
  "unidirectional" flow whose equation evaluated negative silently
  drained its destination stock backwards. D7: enforce Stella semantics —
  clamp non-biflow rates at zero with a run warning.
- **FN-05 — the `nonNegative` stock clamp violated conservation.** The
  clamp zeroed a negative stock *after* integration; the outflow that
  overdrew it had already delivered its full value downstream, creating
  material from nothing. D8: conserve — constrain outflows before
  integration rather than documenting the leak.

## Decision

### Uniflow clamp (D7)

A non-biflow flow whose equation evaluates negative is clamped to zero
**at evaluation time**, in `evaluateAuxsAndFlows` — so the clamp applies
to the flow's *value*, not just its stock application. Downstream
equations referencing the flow, the recorded time series, and scrub/replay
badges all see the applied (clamped) rate; what displays is what flowed.
One deduplicated warning per flow per run names the flow and points at
the biflow setting. A flow with no `biflow` field (older models, XMILE
imports — which set `biflow: false` explicitly) is treated as
unidirectional, matching every creation path's default.

### Conservation-safe non-negative stocks (D8)

`constrainOutflowsForNonNegative` runs after each equation evaluation and
before `computeNetRates`, per nonNegative stock (and per element for
subscripted stocks): when the projected step would overdraw the stock,
every **positive-valued outflow** of that stock is scaled by one common
factor so the stock lands at exactly 0 (Stella semantics). Negative-valued
biflow "outflows" count as inflows in the budget, never scaled. Because
the scaled flow value is what `computeNetRates` applies to *both* of the
flow's stocks, the destination receives exactly what the source gave up —
mass is conserved (pinned by test: source+destination constant to float
tolerance through an overdraw).

Under Euler the constraint is exact. Under RK4 it is applied per
sub-stage evaluation (k1–k4, each against that sub-stage's own projected
stock values, budgeted at the full outer DT) — approximate but
conservative; the old post-hoc clamp (`applyClamps`) is **kept as a
float-dust backstop** and no longer fires in models the constraint
handles.

### Recording decision

The time series records **applied** rates (clamped/scaled), not raw
equation values — the recorded flow is what the stocks actually
experienced. One acknowledged intra-step asymmetry: an auxiliary that
references a flow was evaluated (in topological order) *before* the
conservation scaling ran, so within the step where scaling bites, that
auxiliary saw the unscaled value. The uniflow clamp has no such
asymmetry (it applies at evaluation time). Single-pass constraint in
stock-declaration order: scaling stock A's outflow reduces stock B's
inflow, which can in rare chained cases newly overdraw B within the same
step — the backstop clamp catches that residue rather than iterating to
a fixpoint.

## Consequences

- Both changes can shift existing models' numbers (any model with a
  negative-going uniflow or an overdrawn nonNegative stock). Engine
  version bumped 0.3.0 → 0.4.0; past runs keep their stamped
  `engine_version` (the D3 precedent). Release note required.
- The warning vocabulary distinguishes the three cases: "clamped at zero
  — it is one-way (uniflow)", "outflows were limited to what the stock
  could supply (non-negative, conservation-safe)", and the legacy "clamped
  at zero (nonNegative)" backstop, which now indicates float dust or a
  chained-overdraw residue rather than routine operation.
- Tests: `tests/engine/uniflowConservation3C.test.js` pins clamping,
  biflow pass-through, downstream-visibility of the clamp, exact-zero
  landing, mass conservation, proportional multi-outflow scaling,
  inflow-budgeting, no-op on non-overdrawing models, and RK4 behaviour.
