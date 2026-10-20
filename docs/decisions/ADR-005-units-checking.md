# ADR-005 — Units-Consistency Checking (Symbolic, Warnings Only)

**Status:** Accepted
**Date:** July 2026
**Amended:** October 2026 by [ADR-038](ADR-038-unit-registry-and-dimensional-algebra.md) — the
"symbolic equality only, no unit conversion" decision below is amended: a curated unit
registry adds a dimension layer and conversion factors above the symbolic primitive, so
that a *scale* mismatch ("people/month" against "people/year") is now distinguished from a
*dimensional* one ("people" against "GW") and the warning can name the factor. The
symbolic comparison itself, and the warnings-not-errors decision, are unchanged.

## Context

`validateModel()`'s only unit-related check today (W1) is "did you fill in
the units field" — it never verifies that a filled-in units string is
dimensionally *consistent* with how the variable is actually used. Every
established SD tool (Vensim, Stella, PowerSim) catches real modelling
errors this way — e.g. adding a stock (people) to a rate (people/month) in
one equation is very likely a bug, and today SD Studio has no way to catch
that beyond a human reading the equation carefully.

## Decision

**Symbolic equality only — no unit conversion.** Units are treated as
algebraic symbols (`people`, `month`, `1/year`, `animals*time`), combined by
multiplication/division/exponentiation exactly as written. There is no
notion that `month` and `year` are related, or any conversion factor between
them — that's a materially larger feature (a units *ontology*, not just
consistency checking) and is explicitly out of scope for v1.

**Warnings, not errors.** A detected mismatch is a validator warning
(non-blocking, shown in the existing `ValidationPanel` banner), not an
error that blocks the Run button. Promoting this to a blocking error risks
breaking the 5 existing reference models and any user model that has always
run fine with informally-typed units — flip this to an error only if false
positives prove rare in practice.

**Scope: equation-internal consistency only.** The check walks each
equation's own AST (`+`/`-` and functions whose arguments must match —
`MAX`, `MIN`, `IF_THEN_ELSE`, `NORMAL`, `UNIFORM`) and flags operands with
different symbolic units combined that way. It does **not** attempt to
verify a flow's units against `stock_units / time_unit` — that needs a
declared "time units" concept SD Studio's schema doesn't have today
(`experimentDefaults` has a numeric `dt`/`stopTime`, no unit string), and
guessing at an implicit time unit would mean either inventing a schema field
unilaterally or building a fragile heuristic. Documented as a known gap, not
silently attempted.

**Implementation: a second pass over the same AST, in a new module.**
`src/engine/units.js` — a lightweight parser for unit-expression strings
(`IDENT ('*'|'/') IDENT ('^' NUMBER)?` grammar — much simpler than the
equation grammar, no `+`/`-`, no variables) producing a symbol→exponent map,
plus `inferUnits(ast, unitScope)` which walks the **exact same AST**
`parseEquation()` (equations.js) already produces. This keeps "one parser,
one grammar" intact for equations themselves — `units.js` adds a second
*semantic pass*, not a second equation parser.

**Unknown propagates silently.** Any variable with a blank or unparseable
units string is `UNKNOWN`. `UNKNOWN` combined with anything never produces a
mismatch warning — the check only fires when it's confident, never guesses
at what an unlabelled variable "probably" is. This is why W1 (missing
units) stays as its own separate warning: a variable with no units doesn't
get flagged for inconsistency, but the user still needs to know analysis
was skipped for it.

## Consequences

**Good:**
- Catches a real, common class of modelling error (adding/comparing
  dimensionally incompatible quantities) with zero false positives on
  well-labelled models, and zero false positives at all on unlabelled ones
  (they're silently skipped, not guessed at).
- No new equation grammar, no risk to the existing recursive-descent parser
  or its "no eval" guarantee — `units.js` only reads the AST, never executes.

**Trade-offs:**
- No flow-vs-stock rate consistency (`flow units == stock units / time`) —
  arguably the single most valuable SD-specific check, deferred because it
  needs a time-units concept the schema doesn't have yet. A future ADR
  should address this if/when a model-level time-unit field is added.
- No unit conversion means two variables labelled `month` and `months`
  (a typo, not a real dimensional difference) are treated as genuinely
  different units — a nuisance false positive users will hit occasionally.
- `RAMP` isn't unit-checked (its result depends on `TIME`, which has no
  units concept in this model) — deliberately returns "unknown" rather than
  guessing.

---

## Amendment (August 2026 — Phase 3, PR 3H / FN-10)

Two of the trade-offs above are now closed, exactly as this ADR's own
"future ADR should address this" note anticipated:

- **Flow-vs-stock rate consistency shipped.** The model-level time-unit
  field this check was waiting on has existed since calendar mode
  (`experimentDefaults.timeUnit`); the validator now warns (never blocks,
  per this ADR's advisory-only rule) when a flow's units don't equal its
  attached stock's units per time unit — `people` stock + `weeks` time →
  flows in `people/week`. Skipped entirely when the time unit is
  `unitless`/blank or either side's units are blank/unparseable. One
  warning per flow, naming the expected units. A companion check warns
  when a DELAY/SMOOTH time constant (a plain variable reference as the
  2nd argument, with known units) doesn't carry the model's time unit.
- **Synonyms killed the `month` vs `months` false positive.** Unit
  symbols are canonicalised at parse time (`canonicalUnitSymbol`):
  case-folded, a curated plural/singular + synonym table
  (`person ≡ people`, `years ≡ year`, `usd ≡ dollar`, …), and the
  dimensionless conventions (`dmnl`, `dimensionless`, `fraction`,
  `unitless`, `1`) all parse to "no unit symbol". Deliberately a curated
  table, not a naive trailing-s strip. Every downstream comparison
  (`unitsEqual`, `inferUnits`, the new checks) sees canonical symbols.

Unit **conversion** (factors between units) remains out of scope, as
originally decided.
