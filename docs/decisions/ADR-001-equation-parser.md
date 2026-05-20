# ADR-001 — Recursive-Descent Equation Parser

**Status:** Accepted  
**Date:** May 2026

## Context

SD Studio requires an equation parser and evaluator for the simulation engine.
Professional use in consultancy settings demands that no dynamic code execution
(eval, new Function) is ever used — both for security and auditability reasons.
The parser must serve two purposes simultaneously: validation (detecting errors
at model-save time) and evaluation (computing values each integration step).
Having two separate parsers risks grammar drift and is explicitly forbidden by
CLAUDE.md.

## Decision

The equation parser is a hand-written recursive-descent parser implemented
in a single file (`src/engine/equations.js`).

- One grammar, one implementation, one test suite
- Exports `parseEquation(expression, variableNames)` → AST or error
- Exports `evaluateEquation(ast, scope, rng)` → number
- NO eval(), NO new Function(), NO external parsing library
- The same AST produced by `parseEquation` is consumed by `evaluateEquation`
- Equations are parsed once at model compile time; the AST is cached

Supported grammar: arithmetic (+, -, *, /, ^), unary minus, parentheses,
variable lookup, and built-in functions (MAX, MIN, ABS, IF_THEN_ELSE,
STEP, RAMP, PULSE, NORMAL, UNIFORM, DELAY1, DELAY3, SMOOTH, DELAY_FIXED).

## Consequences

**Good:**
- Fully auditable — no hidden code execution path
- Safe for professional and consultancy use
- Single test suite guarantees validation and evaluation use the same grammar
- Parser errors are descriptive (returned, never thrown)

**Trade-offs:**
- Extending the grammar requires modifying the hand-written parser
- Slower to add new functions than an eval-based approach
- More code than using a parser combinator library (acceptable for this grammar size)
