# ADR-004 — Subscripted (Array) Variables: Single-Dimension MVP

**Status:** Accepted
**Date:** July 2026

## Context

Every SD Studio variable is scalar today. Real consultancy-grade models
routinely need dimensioned variables — a stock or flow that varies "by
region," "by product," "by cohort" — without hand-declaring N separate
scalar variables and N separate equations. This is table stakes in every
established SD tool (Vensim, Stella, PowerSim all call these "subscripts" or
"arrays"). Full array support (multi-dimension, per-element equation
overrides/"except" clauses, subsetting, element-level dependency tracking) is
a large, multi-sprint effort. This ADR scopes a deliberately minimal MVP.

## Decision

**Scope-down (deliberate, not a placeholder):**
- **Single dimension only.** A variable has at most one subscript range.
  No cross-products of two ranges (e.g. Region × Product) in this MVP.
- **Apply-to-all equations only.** Every element of a subscripted
  stock/flow/auxiliary uses the identical equation text. Per-element data
  comes from referencing a subscripted **constant** with distinct per-element
  values, not from per-element equation overrides.
- **Dependency tracking stays at the whole-variable level.** `topologicalSort`
  treats a subscripted auxiliary as one graph node, exactly like a scalar
  one — not per-element. This is a real limitation (a false cross-element
  cycle can't be detected differently from a true one) but keeps the
  existing, already-tested dependency graph unchanged.
- **Table functions are not subscripted in this MVP** — a table function's
  input variable must be scalar (validator error otherwise).

**Schema:**
```js
subscriptRanges: [{ id, name, elements: string[] }]   // new top-level field
```
Stocks, Flows, Auxiliaries, and Constants each gain an optional
`subscript: rangeId | null`. A subscripted Constant's `value` becomes an
object `{ [elementName]: number }` instead of a plain number.

**Reference semantics, inside an equation:**
- A **bare** (unbracketed) reference to another variable of the **same**
  subscript range resolves elementwise — at whatever element the current
  equation is being evaluated for. This is how per-element data flows: a
  subscripted stock's `initialEquation` is literally just `"InitVal"`, where
  `InitVal` is a subscripted constant with per-element values.
- `Var[Element]` (new grammar: `IDENT '[' IDENT ']'`, new `IndexedVar` AST
  node) always resolves to one specific element, from any context — scalar
  or subscripted, same range or different range.
- A bare reference to a subscripted variable from an **incompatible**
  context (a scalar equation, or an equation of a *different* subscript
  range) is a validator error — it must be indexed explicitly. Ambiguous
  bare cross-range/cross-context access is never silently allowed.
- A flow connecting to a stock must share the stock's subscript range (or
  be scalar connecting to a scalar stock) — mismatches are a validator
  error, not a silent per-element mismatch.

**Engine implementation:** the integrator does not gain a second numerical
method. A subscripted variable's per-step evaluation loops over its range's
elements and calls the *same* scalar `evaluateEquation`/RK4/Euler code path
once per element, with a per-element scope substituted in. This is why
BM-10 (a 3-element array vs. 3 independent scalar stocks) is a meaningful
regression guard: it proves per-element evaluation is mathematically
identical to N independent scalar runs, not a new approximation.

## Consequences

**Good:**
- Real per-element modelling (the dominant real-world need — "same
  equation, different regions") without the complexity of multi-dimension
  arrays or per-element equation overrides.
- Zero new numerical methods — RK4/Euler/delay behavior is unchanged and
  reused verbatim per element, so existing benchmarks (BM-1–BM-9) needed no
  changes and still pass unmodified.
- Explicit, validator-enforced boundaries (bare cross-context references,
  flow/stock range mismatches, unknown ranges, bad element names, subscripted
  table-function inputs) mean an invalid model is rejected with a specific
  error, never silently miscalculated.

**Trade-offs:**
- No multi-dimension arrays (Region × Product) — a real limitation for
  larger consultancy models; would need a second ADR if/when demand justifies it.
- No per-element equation overrides ("except" clauses in Vensim/Stella
  terms) — every element of a given variable is mathematically identical
  except for the per-element constant data it reads.
- Dependency-cycle detection is whole-variable, not per-element — a model
  could in principle have a cycle only between specific elements that this
  MVP's cycle detector wouldn't distinguish from a true whole-variable cycle.
- Delay functions (DELAY1/DELAY3/SMOOTH) inside a subscripted equation get
  independent per-element state, keyed by `(variableId, element, call index)`
  — verified by the array-vs-scalar benchmark and dedicated tests, but this
  relies on element iteration order being deterministic across RK4 sub-stages
  (it is, since `elements` is a fixed array and iteration is a simple `for`
  loop — documented here as an implicit invariant, not something a future
  change should casually break).
