# ADR-021: Deterministic Equation Templates

## Status
Accepted

## Context
After removing the Meadows leverage-point tiers from the Analysis panel (the concepts had no structural counterpart in the app), the remaining modelling friction became clear: the interview and AI tools build structure well, but users still have to write every equation from scratch. The existing `EquationEditor` already helps with syntax — autocomplete, function catalog, live validation — but it does not help with *semantics*: what common shape a flow, auxiliary, or initial value should take.

We paused the LLM-powered "suggest an equation" idea to keep cost and hallucination risk low. A deterministic, catalog-based approach gives immediate, predictable help and teaches common SD forms without token spend.

## Decision
Add an equation-pattern catalog and wire it into two places:

1. **EquationEditor toolbar** — an "Insert Pattern" menu listing all applicable patterns.
2. **Inspector panel** — contextual chips under the equation/initial-value field showing the 3–4 best matching patterns for the selected variable.

Patterns are generic, not tied to specific reference models:

- Proportional growth/decay
- Net flow
- Logistic growth
- Gap closure / adjustment
- Ratio / conversion
- Product of two factors
- MIN/MAX clamps
- Conditional switch
- STEP / PULSE test inputs

Each pattern is a template with typed slots (e.g., `{rate}`, `{quantity}`). The engine tries to auto-fill slots from the model by kind and connection, then presents the user with a small slot form to confirm or override. The instantiated equation is inserted only after the user clicks **Insert**.

## Consequences
- Lowers the barrier for users who know the structure but struggle to express it in equations.
- Keeps the user in control: every insertion is explicit and editable.
- Avoids LLM cost/latency/hallucination for this specific task.
- Subscripted variables are handled: same-range references stay bare; cross-range references fall back to a `Var[Element]` placeholder.
- Future LLM "suggest equation" can reuse the same slot UI and treat the LLM output as a pattern suggestion.

## Notes
- Pattern chips are **advisory**; they never auto-apply or replace an equation without the user clicking Insert.
- Patterns are ranked by how many slots they can auto-fill, not by any deep semantic analysis.
- The catalog lives in `src/engine/equationPatterns.js` so the matching/instantiation logic is testable and UI-agnostic.
