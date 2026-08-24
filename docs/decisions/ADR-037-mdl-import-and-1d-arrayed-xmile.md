# ADR-037: Vensim `.mdl` Import + 1-D Arrayed XMILE

**Status:** Accepted
**Date:** August 2026

## Context

FN-20 (August 2026 review, Phase 4): at HEAD, the importer hard-rejected any
subscripted XMILE variable regardless of dimension count, no `.mdl` (Vensim's
native text format) reader existed at all, and the exporter's own comment
admitted a 1-D subscripted model exported as the literal string
`"[object Object]"` for a subscripted constant's value — an acknowledged,
still-open gap.

## Decision

### 1-D arrayed XMILE: real per-element data, not a wider guard

The exporter now emits the standard XMILE v1.0 array shape: a top-level
`<dimensions>` block (per dimension actually used by a surviving variable,
each listing its elements by name) and, per 1-D variable, a
`<dimensions><dim name="…"/></dimensions>` child. A stock/flow/auxiliary's
equation is already ONE shared string that broadcasts across every element
(the same convention the engine itself uses internally) — that shared
`<eqn>` is emitted as-is, no `<element>` children needed. A constant's
per-element `.value` map has no such single shared text (every element
genuinely differs), so it's represented as XMILE's own per-element
`<element subscript="…"><eqn>…</eqn></element>` children instead, with no
top-level `<eqn>`.

The 2+-dimension guard and the `exceptEquations` (per-element equation
override) guard both stay — deliberately asymmetric scope, not an oversight:
**import** is more permissive than **export**. A subscripted variable whose
per-element `<element>` equations genuinely differ (not just differing
numeric values) is accepted on import and represented as a base equation
(the most common per-element text, minimising the resulting exceptions) plus
`exceptEquations` for whichever elements differ from it — matching exactly
how the editor itself represents "everyone shares this, except a few
elements". **Export** of that same shape is still rejected, since this PR's
own scope was closing the acknowledged constant/broadcast-equation gap, not
building exceptEquations export too; a model round-tripped through import
with genuine per-element formula divergence therefore can't currently be
re-exported. Revisiting that asymmetry — implementing `exceptEquations`
export as `<element>` overrides layered on a shared base `<eqn>` — is a
reasonable, self-contained follow-up, not required for this PR's own
acceptance bar.

A variable's dimension is recognized via either XMILE's own
`<dimensions><dim name="…"/></dimensions>` child convention (what this
exporter emits, and the primary form) or a `dims="…"` attribute shorthand
some external tools use — both resolved against the file's own top-level
`<dimensions>` declarations. A dimension name that doesn't resolve, or 2+
dimensions on one variable, is still rejected with a specific, honest error
— the increment that would unlock real 2+-dimension import (cross-dimension
mapping) is the ADR-033 deferral, not this PR.

### `.mdl` (Vensim scalar) import: text-format parsing lives in `mdlImport.js`, equation-syntax translation stays in `xmileDialect.js`

`mdlImport.js` owns exactly the Vensim TEXT FORMAT: `name = expr ~ units ~
doc |` equation groups, the `{UTF-8}` header, the four simulation-control
variables (`FINAL TIME`/`INITIAL TIME`/`TIME STEP`/`SAVEPER`, mapped to
`experimentDefaults`), and — the one Vensim-specific structural
transformation with no XMILE equivalent — decomposing a stock's
`INTEG(net, init)` into separate Loop flow objects. `xmileDialect.js` stays
the single owner of equation-SYNTAX translation (IF/THEN/ELSE, `:AND:`
etc., function-name case-folding, PULSE remapping — all reused unchanged,
vendor `'vensim'`), plus two additions this PR needed to pick up (both
previously flagged in that file's own header as explicitly not attempted):

- **RANDOM UNIFORM(min, max, seed)** / **RANDOM NORMAL(min, max, mean,
  stdev, seed)** — Vensim's two-WORD function names (not single
  identifiers, so the parser needs its own two-token lookahead) remapped to
  Loop's `UNIFORM(min, max)` / `NORMAL(mean, stdev)`, each with a warning
  naming exactly what got dropped (the seed always — Loop seeds an entire
  run via `createPrng`, not one call; `RANDOM NORMAL`'s `[min, max]` clamp
  too, since Loop's `NORMAL` has none). Any other `RANDOM` family
  (`POISSON`, `EXPONENTIAL`, …) or a non-matching argument count is left
  completely unchanged with a warning — the same "only well-documented
  cases, never guess" restraint the existing PULSE remapping already uses.
- **`WITH LOOKUP(input, ((x1,y1),(x2,y2),…)))`** — synthesizes a real table
  function object and rewrites the call site to `LOOKUP(tableName, input)`,
  via a new opt-in `translateEquationWithTables()` (a strict superset of
  `translateXmileEquation`'s translation, differing only in that it also
  returns any newly-synthesized tables). Kept opt-in, not folded into
  `translateXmileEquation` itself, because XMILE's own `<eqn>` text
  realistically never carries raw Vensim `WITH LOOKUP` syntax (a proper
  XMILE export already converts it to `<gf>`) — this is a `.mdl`-import-
  specific need; wiring it into `xmile.js`'s own importer too was considered
  and deliberately left out as unnecessary scope for this PR.

### `INTEG` decomposition: sign-aware, name-preserving where possible

A stock's net expression is decomposed via a NEW dedicated helper,
`parseVensimNetTerms` (xmileDialect.js) — parses the expression once and
walks the resulting `+`/`-` tree, propagating sign correctly through
arbitrary nesting whether parenthesized or not (`a - (b - c)` and
`a - b + c` decompose to the identical three signed terms; this is standard
algebraic sign propagation, not a heuristic). Each resulting term becomes
one flow: an added term is an inflow (`destStockId` = the stock), a
subtracted term an outflow (`sourceStockId` = the stock) — **its own
equation text carries no sign**, only its position (source vs dest)
determines direction, matching how every other flow in this engine already
works.

The COMMON, expected Vensim pattern — `Stock = INTEG(Inflow - Outflow,
init)`, with `Inflow`/`Outflow` separately defined elsewhere as their own
named equations — is handled specially: a term that's a bare reference to
an already-separately-defined (and not yet claimed by another stock) Vensim
variable "claims" that variable's own name, units, and equation AS the
flow, rather than synthesizing a redundant wrapper that just references it
by name one hop removed. A term that's anything else (a product, a function
call, an inline expression with no name of its own) is synthesized as a new
flow (`"${stockName} flow ${n}"`). A net expression that doesn't decompose
into a `+`/`-` chain at all (e.g. its top level is a single `IF THEN ELSE`,
a product, or anything that fails to parse) becomes ONE net biflow — the
plan's own documented fallback, warned about explicitly so the user knows
to check whether the two-way behaviour is actually intended.

### Multi-word (unquoted) variable names: quoted before translation, not tokenized specially

Vensim lets an equation reference a multi-word variable name completely
unquoted (`Birth Rate * 2`). `xmileDialect.js`'s tokenizer — shared with
Loop's own `equations.js` — has no notion of a multi-token bare identifier,
only a QUOTED one (`"Birth Rate"`). Rather than build a second, Vensim-aware
tokenizer, every declared multi-word name in the file is quoted in place
(longest names first, skipping spans already inside quotes) before ANY
equation text is handed to the dialect translator — a Vensim-specific text
preprocessing step, so it lives in `mdlImport.js`, not `xmileDialect.js`.

### Explicitly out of scope, documented not silently dropped

- **The sketch section** (Vensim's `\---///`-delimited diagram coordinates)
  — per the plan's own escape hatch ("if cheap, else ignore — models
  auto-layout anyway"). This app's auto-layout already produces a usable
  diagram; parsing Vensim's own coordinate format didn't clear that bar.
- **Subscripted (arrayed) Vensim variables** (`Var[Dimension]` syntax) —
  this is explicitly the SCALAR importer (per the plan's own title); a
  subscripted variable is rejected with a specific error, not guessed at.
- **Conveyors, macros (`:MACRO:`), and multi-module files** — rejected with
  a specific error, same as XMILE's own importer.

## Consequences

- No engine-version bump — both are import/export-layer changes, no
  simulation-semantics change.
- New module `src/engine/mdlImport.js`; `xmileDialect.js` gains
  `translateEquationWithTables` and `parseVensimNetTerms`, both additive
  (existing `translateXmileEquation` callers, including `xmile.js`'s own
  importer, are entirely unaffected — verified by the full existing
  `xmileDialect.test.js`/`xmile.test.js` suites passing unchanged);
  `xmile.js` additionally exports `slugId` (shared id-generation
  convention, reused by `mdlImport.js`).
- `ModelLibrary.jsx`'s existing XMILE import entry point now also accepts
  `.mdl`, dispatched by file extension to the appropriate parser — both
  return the same `{ model, warnings }` shape, so the existing
  warning-display and `createFromJson` wiring needed no changes.
- Tests: `xmileArrays4H.test.js` (13) — export shape, full round-trip
  including an actual `buildModel`/`run`, uniform-numeric-broadcast
  expansion, majority-base/exceptEquations decomposition, and both
  rejection cases. `xmileDialect4H.test.js` (14) — RANDOM UNIFORM/NORMAL
  remapping and its restraint cases, WITH LOOKUP synthesis including
  nested/multiple/malformed cases. `mdlImport4H.test.js` (16) — the classic
  births/deaths INTEG-decomposition pattern end-to-end (including an actual
  simulated run matching the closed-form exponential-growth answer), WITH
  LOOKUP + RANDOM UNIFORM together with a non-decomposable product term, the
  non-decomposable-net-expression biflow fallback, all four rejection
  cases, and the duplicate-definition/missing-control-variable honesty
  defaults. `xmile.test.js`'s own subscript-rejection test was updated (not
  just left to fail) to reflect the new, more precise behaviour: 1-D is now
  accepted when properly declared, only an unresolvable dimension name or
  2+ dimensions is still rejected.
