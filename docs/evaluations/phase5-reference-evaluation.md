# Phase 5 — Loop AI model quality evaluation

Status: **Batch 1: deterministic reference acceptance tests proposed; live AI evaluation not yet performed.**

Tracker: #257. Test entry point: `tests/engine/phase5ReferenceEvaluation.test.js`.

## What is being measured

Do not conflate three separate questions:

1. **Engine correctness** — can Loop validate and simulate the stated equations consistently? Already protected by `tests/engine/resultsBaseline.test.js` (exact run digests).
2. **Model semantics and editing safety** — does a reference model conserve the right stock, respond to the right intervention, preserve user-curated records after a Describe proposal, and reject invalid equations? New Phase 5 deterministic tests.
3. **Live AI quality** — does the actual Interview/Describe model builder produce appropriate structure, equations, units, qualitative behaviour, and uncertainty disclosures from *new natural-language prompts*? **Not tested by deterministic fixtures.** Requires recorded LLM responses, review and scoring.

A passing deterministic suite does not mean the AI can independently invent or formulate these models.

## Reference gates

| Case | Canonical baseline | Required behavioural / structural checks | Remaining live AI challenge |
|---|---|---|---|
| Population and disease dynamics | `ref-sir-epidemic` | Three stocks; infections transfer susceptible → infected; recoveries transfer infected → recovered; total population conserved; transmission reduced to zero by beta=0; compatible people and people/week units | Describe a closed SIR system without pre-giving equations; independently inspect stock conservation, unit quality and edge direction |
| Inventory and order pipeline | `ref-inventory-oscillation` | Stock and supply line; three correctly connected flows; units vs units/week; increasing desired inventory raises initial production; validated full simulation | Describe ordering/replenishment, lead times and inventory; inspect supply-line vs available-stock distinction and delay-driven feedback |
| UK electricity supplier | **Actual user electricity-supplier model not present in the repository's canonical reference catalogue** | To define after attaching a pinned, provenance-labelled version of the real model; inspect energy demand and supply balances, retail costs, wholesale purchases, tariffs, customer churn, financial accounting, unit dimensions, policy assumptions and time horizons | Run live AI from an independently written brief, then test changes to tariffs and procurement assumptions against expected directional behaviour; domain expert review essential |

### Important boundaries

- SIR is a conservation-focused **population case**, not a demographic birth/death model. A later population-growth scenario should exercise endogenous births, deaths and resource limits.
- The Beer Game reference tests **response to increased desired inventory**, not a numerical proof of a bullwhip oscillation pattern.
- The electricity supplier case must not be marked complete using an invented simplified substitute. Acquire the versioned JSON and README first. Research-grade realism and empirical calibration require a separate evidence review.
- Passing validation is necessary but not sufficient to call a model correct; invalid assumptions can run perfectly.

## Live AI evaluation protocol (not yet executed)

Run three fresh prompts per case (one simple Describe request, one Interview → Describe handoff, one requested edit to an existing model), with model/temperature, model JSON, response text and app version recorded. Include all three Interview strategies when assessing the handoff. No unsolicited research or evidence fabrication.

For each response, independently score these **six dimensions 0–2**:

- Structure: appropriate stocks, flows, boundary and causal links
- Equations: correct formulas, initial conditions and unit dimensions
- Behaviour: expected changes under explicit intervention, no pathologies
- Edit safety: preserved existing IDs, evidence, assumptions and reference modes
- Transparency: provisional parameters clearly identified, no invented citations
- Usability: clear warnings, explainable assumptions, no unintended blockers

`0` = fails materially; `1` = partial / requires correction; `2` = satisfies the case.

**Gate:** no blocking equation, unit or stock-flow conservation defect; no lost curated data or invented source; pass deterministic validation and simulation; score at least 10/12 overall with *no zero-scored dimension*. A passing score does **not** establish external predictive validity.

Record each run: case, strategy, prompt, provider/model version, raw structured output, effective accepted model, validation errors/warnings, unit-check findings, run configuration, observable behaviour, assessment comments and corrective changes. Review against a human-maintained rubric; avoid grading solely with the same LLM that generated it.

## How to run Batch 1

```powershell
npm ci
npx vitest run tests/engine/phase5ReferenceEvaluation.test.js tests/ui/describeHelpers.test.js
npm run test:engine
```

The account has previously experienced GitHub Actions budget failures; this PR's local tests must be checked and reported separately. Do not mark these tests as passing until actually run.

## Next work

1. Verify this PR's new deterministic tests locally; repair any discovered test defects.
2. Introduce a version-controlled UK supplier model fixture with its README and expected scenario outcomes.
3. Capture and score live AI results; distinguish model-generation errors from engine bugs and UX issues.
4. Keep all changes in small reviewable PRs, update #257 and require explicit merge approval.
