# ADR-003 — XMILE Model Interchange (Scalar-Only)

**Status:** Accepted
**Date:** July 2026

## Context

SD Studio models are only readable/writable as SD Studio's own JSON shape via
Supabase. This locks users into the tool: reference models from the SD
literature, teaching material, and models built in Vensim/Stella/iThink can't
be brought in, and nothing built in SD Studio can be shared with the wider
System Dynamics community or other tools. XMILE (OASIS) is the standard
interchange format for stock-and-flow models and is the natural target.

SD Studio does not yet support arrays/subscripts (that's a separate, larger
piece of work — see the roadmap). This ADR scopes XMILE support to what SD
Studio can already represent.

## Decision

**Module placement:** `src/engine/xmile.js`. XMILE conversion is not
simulation logic, but it must satisfy the same constraint that matters here —
zero React/DOM/Supabase dependencies, and it must run identically in the
browser, in a Web Worker, and in Node (for tests) so a model can be imported
or exported from any of those contexts without special-casing. `src/engine/`
is the only directory with that property today, so this is a deliberate
extension of what lives there, not a claim that XMILE mapping is "simulation
logic" in the sense the rest of that directory is.

**Dependency:** `fast-xml-parser` (pure JS, no DOM dependency — works in
Node/browser/Worker). Same category as the existing `html2canvas`/`docx`
dependencies (a format/output concern), not a state-management or styling
library, so it doesn't conflict with the stack's specific bans.

**Field mapping:**
- `sim_specs` (start/stop/dt/method) ↔ `experimentDefaults` (start is assumed
  0 — SD Studio has no separate model start-time concept).
- Stocks ↔ `<stock>`, with `<inflow>`/`<outflow>` children built from scanning
  every flow's `sourceStockId`/`destStockId` on export, and read back the same
  way on import (a flow with no matching inflow/outflow entry imports with a
  null source/dest — an exogenous "cloud" flow, which SD Studio already
  supports).
- Flows ↔ `<flow>`, Auxiliaries ↔ `<aux>`.
- **Constants have no XMILE element of their own** (neither does any other SD
  tool — Vensim/Stella represent them as an `<aux>` with a literal-number
  equation). SD Studio constants export as `<aux>` the same way. On import, an
  `<aux>` whose `<eqn>` is a bare numeric literal (no variable references, no
  operators) is imported as a Constant; anything else imports as an
  Auxiliary. This is a heuristic, not a certainty — flag it as a known
  limitation.
- Table functions ↔ any variable element with a nested `<gf>` (graphical
  function) child: `<xpts>`/`<ypts>` map to `xyData`, `<gf type="discrete">`
  vs the continuous default maps to `interpolation`. The element's own
  `<eqn>` gives the input variable name.
- Graph layout ↔ `<views><view>` with `x`/`y` per variable, imported back into
  `graph.nodes` — cosmetic but worth preserving since re-importing a model you
  just exported should look the same.

**Explicitly not translated (lost on export, rejected on import):**
`biflow`, `goals`, `causalLinks`, and `description` have no faithful XMILE
representation and are dropped on export (description is placed in
`<header><doc>` on a best-effort basis but isn't guaranteed to survive a
round-trip through another tool). On import, constructs SD Studio cannot
represent are **rejected with a specific error naming the construct**, not
silently dropped: subscripted/array variables, `<macro>` definitions,
conveyor stocks, and multi-module models (more than one top-level `<model>`
element). A partially-translated model that silently drops semantics is worse
than an import that fails and tells the user why.

## Consequences

**Good:**
- Real interchange with the wider SD tooling ecosystem, without waiting on
  array/subscript support.
- Failing loudly on unsupported constructs means an imported model is either
  fully faithful or the user knows exactly what wasn't understood — never a
  silently wrong model.

**Trade-offs:**
- The constant-vs-auxiliary heuristic on import is not 100% reliable (a
  tool that writes a formula-derived value that happens to simplify to a
  literal would misclassify) — acceptable because it only affects which tab
  a variable is edited in, not simulation semantics.
- `biflow`/`goals`/`causalLinks` are lost on export; re-importing an
  SD-Studio-exported XMILE file will not reproduce those fields.
- Once arrays/subscripts ship, this mapping needs a second pass — this ADR
  covers the scalar case only, by design (see roadmap sequencing).

## Amendment (October 2026): flow direction and small field mappings

`biflow` is no longer lost. XMILE flows are two-way unless marked
`<non_negative/>`, while Loop flows are one-way unless `biflow` (ADR-032),
so export writes `<non_negative/>` on every one-way flow and import sets
`biflow` from its absence (or from a `<behavior>` non-negative default).
Before this, every imported flow was one-way, so a Stella two-way flow was
clamped at zero, and a Loop round trip turned two-way flows one-way.
Flow and constant descriptions (`<doc>`), constant `min`/`max` (`<range>`)
and `sim_specs time_units` now round-trip too. Stella queue stocks and
leakage flows are rejected by name alongside conveyors, rather than being
imported as ordinary stocks and flows.
