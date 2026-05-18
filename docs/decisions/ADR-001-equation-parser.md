# ADR-001 — Equation Parser: Recursive-Descent with No eval()

**Status:** Accepted
**Date:** May 18, 2026

## Context

SD Studio requires a safe, deterministic equation parser for evaluating
stock, flow, auxiliary, and constant expressions. The parser is used in
both `validateModel()` (synchronous pre-run validation) and the engine
integrator (runtime evaluation). Professional use requires that no
dynamic code execution be possible — users must not be able to inject
arbitrary JavaScript through model equations.

## Decision

Use a hand-written recursive-descent parser implemented in
`src/engine/equations.js`. The parser will:

- Support arithmetic operators (+, -, *, /, ^)
- Support built-in functions (ABS, MIN, MAX, SQRT, LN, EXP, DELAY1, DELAY3, SMOOTH, DELAY_FIXED)
- Support variable references (stocks, flows, auxiliaries, constants, table functions)
- Support parenthesized expressions
- Return a parse tree that is evaluated by a separate evaluator function
- NEVER use `eval()`, `new Function()`, or any form of dynamic code execution

The same parser and evaluator will be used by both `validateModel()` and
the engine integrator, ensuring consistency between validation and execution.

## Consequences

- **Positive:** Safe — no code injection possible. Testable — parse tree
  can be inspected and unit-tested independently. Auditable — the grammar
  is explicit and documented.
- **Negative:** Slower to extend than eval-based approaches. Adding new
  functions requires modifying the parser and evaluator, not just
  registering a new function name.
- **Risk:** Parser bugs could cause incorrect evaluations. Mitigated by
  comprehensive unit tests and the benchmark register.
