# ADR-048: XMILE Interchange — Stella Names, XMILE Functions, Modules, Macros, 2-D Arrays and an Import Report

**Status:** Accepted
**Date:** November 2026
**Extends:** ADR-003 (XMILE interchange), ADR-037 (`.mdl` and 1-D arrayed XMILE)
**Closes:** the October 2026 XMILE gap audit, and capability-register deferral M6a (2-D XMILE)

## Context

The October 2026 audit found that Loop's XMILE support failed silently on real
Stella and Vensim files rather than loudly:

- **Names were matched exactly.** XMILE treats names as case-insensitive and
  treats spaces, underscores and Stella's `\n` line breaks as the same
  character. A Stella file names a flow `Birth Rate` and writes `birth_rate`
  in equations, so flows came in disconnected and equations failed to parse.
- **Functions travelled under Loop's names.** Export wrote `SMOOTH`, `XIDZ`,
  `INITIAL`, `IF_THEN_ELSE`; Stella reads `SMTH1`, `SAFEDIV`, `INIT` and
  `IF … THEN … ELSE`. Import did not know `SMTH1`, `SAFEDIV`, `INIT`, `DELAY`,
  `INT`, `MOD` or `LOG10`.
- **PULSE meant something else.** XMILE's `PULSE(amount, first[, interval])`
  moves `amount` in one time step; Loop's `PULSE(height, start, width)` holds
  `height` for `width`.
- **Graphical functions** written Stella's way (`<xscale>` with y points only,
  `sep=";"`, a standalone `<gf>` called as `effect(x)`, an expression as input)
  came in empty or unconnected.
- **Warnings were lost.** The Library created the model and opened it straight
  away, which cleared the warning text before anyone could read it.

Run against the 123 XMILE files in the SDXorg test suite
(github.com/SDXorg/test-models), Loop imported and reproduced the reference
output for 7.

Simon first capped the work at fixing the silent errors, then asked for the
import and export gaps to be filled. Conveyors and queues were confirmed as
out of scope: they need new engine behaviour, not interchange work.

## Decision

### Names (`xmileNames.js`)

`canonicalXmileName` is the matching key on import: lower case, quotes
removed, and runs of spaces, underscores or `\n` made one `_`. Every reference
(equations, `<inflow>`/`<outflow>`, `<connect>`, views, group entities, table
inputs) resolves through it. Loop keeps the name attribute as written, with
`\n` made a space (or an underscore in an underscored name). On export,
`xmileEquationName` writes a name the way Stella does (`Birth_Rate`), quoting
anything that is not a plain identifier or that is an XMILE built-in.
Two Loop names that XMILE would treat as one are reported on export.

### Functions, both ways (`xmileDialect.js`)

Import maps the XMILE library onto Loop: `SMTH1/SMTH3/SMTHN`, `DELAY`
(pipeline, initial value defaulting to the input), `DELAYN`, `SAFEDIV`, `INIT`,
`LOG10`, `LOG(x, base)`, `INT`, infix and function `MOD`, `EXPRND`,
`LOGNORMAL(mean, sd)` (converted exactly to Loop's log-space parameters),
one-argument `MIN`/`MAX` over arrays (`VMIN`/`VMAX`), `SUM`/`MEAN` of `x[*]`,
`SINH`/`COSH`/`TANH` (written out with `EXP`), `PI`, `DT`, `STARTTIME`,
`STOPTIME`, random functions' seed arguments (dropped, reported), unary plus,
`{comments}`, `???` placeholders, and XMILE's precedence for `-a^b`.
`ARCSIN`, `ARCCOS`, `ARCTAN` and `FLOOR` were added to the engine, since they
have no exact Loop spelling (model format 4).

Vendor matters in two places. A file from Vensim (via xmutil) keeps Vensim's
meaning: `INT` truncates (Loop's `INTEGER`) and `MOD` keeps the dividend's
sign. A Loop file keeps Loop's own three-argument `PULSE`. Otherwise XMILE's
standard meaning applies.

`PULSE(amount, first)` becomes `PULSE(amount / DT, first, DT)`, and a
repeating one `PULSE_TRAIN`, so the same amount moves in one step. Under RK4
a one-step pulse is smoothed, and the report says so.

Export is the reverse (`loopEquationToXmile`): `SMOOTH → SMTH1`, `XIDZ/ZIDZ →
SAFEDIV`, `INITIAL → INIT`, `DELAY_FIXED → DELAY`, `IF_THEN_ELSE → IF … THEN …
ELSE`, `LOOKUP(t, x) → t(x)`, `VMAX(x) → MAX(x[*])`, `INTEGER(x)` → an explicit
truncation with `INT`, and `PULSE`/`PULSE_TRAIN` → an explicit `IF` on `TIME`
that keeps Loop's meaning exactly. An equation that needs none of this is
written byte for byte as it was. `SAMPLE_IF_TRUE`, `SAMPLE_ON_CHANGE` and
`DATE` have no XMILE equivalent and are reported.

### Structure

- **Modules** are flattened: each `<module>` instance becomes a sub-model, and
  its connected inputs are replaced by the variables they connect to (`.x` is
  the top level, `m.x` a variable in module `m`). A module variable keeps its
  own name when unique, else gets `name (module)`.
- **Groups** import as sub-models; sub-models export as `<group>`s.
- **Expression macros** are expanded where they are called. A macro with its
  own stocks is reported, and calls to it are left for the modeller.
- **Arrays** of any number of dimensions import and export, including
  per-element equations (`<element subscript="a, b">`), `<dim size="n">`,
  numeric subscripts, `"1, 2, 3"` value lists, and one `<eqn>` per element.
  `x[Dim]` becomes Loop's bare reference when the dimensions line up, and one
  equation per element when they don't (extra dimensions, shared elements).
- A stock whose **initial value reads another stock** (which Loop's validator
  forbids) gets that stock's initial value written in its place.
- **Graphical functions**: `<xscale>`, `sep`, `type`/`discrete`, standalone
  `<gf>` (exported back as standalone), and an expression input, which gets
  its own `<table> input` variable.
- **sim_specs**: a missing method is Euler (the XMILE default, previously
  RK4); `<dt reciprocal="true">`; `RK2`/`RK45` run as RK4, reported.
- `<non_negative>false</non_negative>` is honoured; `<behavior>` defaults now
  cover stocks as well as flows.

Conveyors, queues and leakage flows still stop the import, now with a pointer
to the AI route (prompt pack or MCP).

### The report

`xmileToModelJson` returns `report: { changed, dropped, review }` alongside
`warnings` (= dropped + review, for older callers). Notes are grouped, so a
rename used 200 times is one line with examples. The Library shows the report
**before** the model is created, with Create and Cancel, and points larger
arrayed models to the AI route. Export uses `modelJsonToXmileWithReport` and
shows what another tool may read differently.

## Verification

`tests/fixtures/xmile-sdxorg/` holds 22 SDXorg files with their reference
outputs (MIT licence); `tests/engine/xmileConformance.test.js` checks each
against the reference output, both directly and after export to XMILE and
re-import. `tests/engine/xmileInterchange.test.js` covers each mapping, and a
Loop model using PULSE, SMOOTH, XIDZ, INTEGER, INITIAL, LOOKUP, `-2^2`,
names with spaces and a sub-model runs identically after a round trip.

Across the full SDXorg XMILE suite (`.xmile` and `.stmx`), 90 of 123 files
now import and match the reference output (7 before), and every one of those
still matches after a round trip through Loop's exporter. The 33 that don't:

| Files | Why |
|---|---|
| 16 array tests | the Vensim conversion left `???` placeholders (and lost a subrange declaration); the report lists each placeholder |
| 8 macro tests | the macro definitions are not in the files |
| 4 non-negative tests | Stella limits outflows to keep a non-negative stock at zero; Loop's semantics differ (ADR-032) |
| 5 others | converter artefacts (lost `ACTIVE INITIAL`, an auxiliary named as a stock's inflow, a postfix `not`) and one division by zero, which Loop stops on and Stella returns 0 for |

Pre-1.0 Stella files (variables straight under `<model>`) are read too.

Nobody on the project has a Stella or Vensim licence, so files exported by
Loop have not been opened in those tools; the round-trip tests are the
evidence that exported equations keep their meaning.
