# ADR-033: Subscript Aggregation & Arrayed Overrides

**Status:** Accepted
**Date:** August 2026

## Context

FN-08 (August 2026 functionality review): the subscript system implements
strict same-ordered-dimension bare references and explicit indexing, but
there was no way to aggregate over a dimension — "total population across
the regions", the single most-used array feature — and `applyOverrides`
skipped subscripted variables entirely, so arrayed models could not be
swept, scenario-tested, or slider-driven at all.

## Decision

### Aggregation: `SUM(x)` / `MEAN(x)` / `VMAX(x)` / `VMIN(x)`

The argument is a **bare subscripted variable name** — the one context
where a bare reference to a subscripted variable is legal from any owner
context. Always a **full reduction** over every composite element (1-D or
multi-D alike), returning a scalar usable anywhere in an expression.
`VMAX`/`VMIN` take Vensim's vector names, leaving the existing 2-argument
scalar `MAX`/`MIN` untouched.

Implementation: at evaluation the reduction reads the value map straight
from `scope.__arrays` (subscripted constants, stocks, and every
already-evaluated aux/flow array live there; topological ordering
guarantees a referenced array exists before its consumer evaluates —
`getComputeDependencies` already collects the argument as a dependency
edge). The validator's `checkEquationSubscripts` exempts exactly this
context from the strict no-bare-reference rule, and errors on a scalar
argument or a non-name expression. Units: aggregations are passthrough
(a SUM of people is people).

**Scope cut, deliberate:** Vensim's marked-dimension partial reduction
(`SUM(x[dim!])` — reduce one dimension of a multi-D variable, leaving the
others live in a subscripted owner context) is **deferred**. It requires
threading per-element evaluation context through the reduction, which
belongs with dimension-to-dimension mapping and subranges (all deferred
together as the next array increment). Full reduction covers the
total-across-regions case the review names as the dominant use.

### Arrayed overrides

Override keys gain an element form (`parseOverrideKey`):

- `id` — a scalar variable, or a subscripted one applied **uniformly**
  to every element;
- `id::element` — one composite element (`composeElementKey` format,
  `'c1::North'`, `'c1::North|Widget'`).

For constants the per-element value map is patched (or rebuilt, for
uniform); for subscripted stocks a per-element initial lands in
`exceptEquations` (the same per-element mechanism the editor uses) while
uniform rewrites the default initial and clears exceptions — on the run's
snapshot copy, never the saved model. Unknown ids/elements, and any
subscripted target whose ranges have been deleted (nothing addressable),
are reported in `skipped` — the value map is never clobbered.

`listOverridableVariables` expands a subscripted variable to one row per
element (`id::element` keys, `name[element]` labels) when the element
count is ≤ 12, else offers a single uniform row — a slider panel with 40
element rows helps nobody. Every row carries `baseId` (the underlying
model variable) for callers that join back to `model.constants`/`stocks`.
Because the sliders, scenario, and Monte Carlo panels all round-trip
opaque ids from `listOverridableVariables` into `applyOverrides`,
per-element sweeping/scenario-testing/Monte Carlo works with almost no UI
change (one `baseId` join fix in LiveParameterSliders).

## Consequences

- Purely additive — no engine-version bump; models without aggregations
  or arrayed overrides are byte-identical.
- The `skipped` contract is preserved and extended to element keys, so
  stale saved scenarios degrade with a warning, exactly as before.
- Deferred, tracked for the next array increment: marked-dimension
  partial reduction, dimension mapping, subranges, per-element
  `min`/`max` slider ranges.
- Tests: `tests/engine/subscriptAggregation3I.test.js` (17) — reductions
  over constants/stocks/auxes/2-D, scalar-in-expression composition,
  validation of both the new legality and the preserved strictness,
  per-element/uniform/unknown-element overrides, stock exceptEquations
  behaviour, list expansion + the >12 collapse, an end-to-end overridden
  run, and Monte Carlo per-element paramSpecs.
