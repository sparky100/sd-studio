# ADR-016 — Comparison and Logical Operators

**Status:** Accepted
**Date:** 2026-07-29

## Context

A user asked the AI model-building assistant to build a thermostat model
(heater switches on below a setpoint, heat leaks continuously to ambient).
The assistant tried the obvious approach — a flow gated by a threshold
condition — and failed outright: `Unknown function 'IF'`, then, once it
guessed at bare comparison syntax, `Unknown character '<'`. The equation
grammar in `src/engine/equations.js` had no comparison or logical operators
at all; the tokenizer only recognized `+-*/^(),[]`. This isn't an
AI-assistant-specific gap — a human hand-typing the same equation hits the
identical parse error. Any threshold/hysteresis-style model (thermostats,
capacity caps that switch behavior, on/off controllers) was unbuildable.

## Decision

**Add `<`, `>`, `<=`, `>=`, `=`, `<>` comparison operators and `AND`, `OR`,
`NOT` logical operators to the existing hand-written recursive-descent
parser/evaluator**, extending the grammar established in ADR-001. No new
parser, no `eval()`/`new Function()` — the file's own header comment
forbids it, and this change keeps that invariant.

**Precedence chain** (lowest to highest binding):
`OR` < `AND` < `NOT` < comparison < `+ -` < `* /` < `^` < unary `-` < base.
This matches the conventional reading of an expression like
`temperature < setpoint AND NOT override` — comparisons bind tighter than
the logical operators combining them, and `NOT` binds tighter than `AND`
so `NOT a AND b` parses as `(NOT a) AND b`. `AND`/`OR` ride the existing
`IDENT` tokenizer branch and are special-cased by exact (case-sensitive,
uppercase) token value in the parser, matching this codebase's existing
all-caps function-name convention — no tokenizer changes were needed for
them, only for the comparison symbols.

**Comparisons are non-chaining**: `1 < 2 < 3` is a parse error, not
`(1<2)<3` or a mathematically-chained `1<2 AND 2<3`. `parseComparison`
parses at most one comparison operator per level (`expr [COMPARE expr]`,
bracket not brace). Silently accepting either reinterpretation risks
authors misreading their own equations; a parse error forces an explicit,
unambiguous rewrite.

**Comparisons and logical operators evaluate to `1`/`0`, feeding
`IF_THEN_ELSE` unchanged.** `IF_THEN_ELSE(cond, a, b)` already treated any
nonzero value as true; comparisons/logicals just make constructing that
condition possible without a workaround. `AND`/`OR` treat any nonzero
operand as true, consistent with `IF_THEN_ELSE`'s existing definition of
truthiness — so `(x < 10) AND y` and `IF_THEN_ELSE(x < 10, 1, 0) * y`-style
idioms compose predictably.

**`NOT` is a dedicated AST node type (`{type:'Not', operand}`), not an
overloaded `Unary`.** `Unary` already means arithmetic negation
(`-evalNode(operand)`); giving `NOT` its own node keeps that case, and
every existing test against it, completely untouched, and keeps unit
inference (`units.js`) correctly falling through its generic
`default: return UNKNOWN` rather than silently applying arithmetic-unary
unit logic to a logical operator.

**`AND`/`OR` are eager, not short-circuiting.** Both operands are always
evaluated. This is consistent with `IF_THEN_ELSE` already being eager (all
three arguments evaluate before the branch is chosen) — introducing
short-circuit evaluation for logical operators while keeping `IF_THEN_ELSE`
eager would make the grammar internally inconsistent for no real benefit,
since equations here are pure/side-effect-free besides RNG draws and
delay-registry sentinels.

**Every "parse a sub-expression" call site was rewired from
`parseExpression` to the new top-level `parseOr`**: `parseEquation`'s entry
point, the parenthesized-expression branch, and both function-argument call
sites in `parseBase` (first argument and the comma-separated rest) — this
is what lets `IF_THEN_ELSE(temperature < setpoint, a, b)`'s first argument
actually parse as a comparison rather than erroring on the bare `<`.

**A new validator warning (W9), not an error, when a variable is literally
named `AND`, `OR`, or `NOT`.** Those names are now unreferenceable in any
equation (the parser will always treat the bare token as the keyword, not a
variable lookup) but the model can still be built and simulated as long as
nothing tries to reference the badly-named variable — consistent with this
validator's existing convention of warning (not blocking) on issues that
don't prevent simulation.

## Consequences

**Good:**
- Unblocks the entire class of threshold/hysteresis-style models
  (thermostats, capacity caps, on/off controllers) that were previously
  impossible to express, for both the AI Designer and hand-typed equations.
- No `eval()`/`new Function()` introduced anywhere — the recursive-descent
  invariant from ADR-001 holds exactly as before.
- `getReferencedVariables` and `getDelayTimeConstants` needed zero changes:
  both walk the AST generically via `.left`/`.right`/`.operand`/`.args`
  presence, and `Not`'s `.operand` shape (matching `Unary`) and the new
  `BinOp` ops are picked up automatically.
- `units.js`'s `inferUnits` needed zero changes: its `BinOp` switch already
  falls through to `UNKNOWN` for operators it doesn't specifically handle,
  and its outer node-type switch already has a generic `default: return
  UNKNOWN` that covers the new `Not` node type safely.
- `xmile.js` needed zero changes: it passes equation text through opaquely
  and never inspects the grammar.
- The AI Designer prompt now documents the exact grammar (arithmetic,
  comparisons, logicals, and the complete `FUNCTION_CATALOG`) instead of
  giving the model zero syntax guidance, which is what let it invent
  unsupported syntax (`IF(...)`) in the first place.

**Trade-offs:**
- Narrow reserved-word collision risk: a model authored (by hand or by the
  AI Designer) with a variable named `AND`, `OR`, or `NOT` now silently
  can't have that variable referenced by name in any equation. Mitigated by
  the new W9 validator warning, not eliminated — an author who ignores the
  warning still can't reference the variable. Considered and rejected:
  requiring quoted-identifier syntax (`"AND"`) to disambiguate would keep
  the name usable but adds parser complexity for a case better handled by
  telling the author to rename.
- `AND`/`OR` eagerness means an untaken branch of a logical expression that
  calls `NORMAL`/`UNIFORM` still consumes an RNG draw from the shared
  stream, exactly as an untaken `IF_THEN_ELSE` branch already does today —
  a pre-existing characteristic of this engine's determinism model, not a
  new one introduced by this change.
