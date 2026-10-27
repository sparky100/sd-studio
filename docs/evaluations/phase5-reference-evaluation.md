# Phase 5 — Loop AI model quality evaluation

Status: **Batch 1 deterministic reference gates extended to workforce dynamics; local execution and live AI evaluation not yet verified.**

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
| Workforce supply and training pipeline | `ref-workforce-supply` | Two stocks, three connected flows; with hiring and retirements disabled the 1,200 initial people are conserved; faster training increases early productive workforce; existing Describe metadata remains intact | Independently prompt the AI for hiring, training pipeline and attrition; inspect whether it avoids treating trainees as instantly productive workers |
| UK electricity supplier | **User supplied the actual 26 October 2026 GAP3 JSON; needs pinning in the PR fixture path** | Pinned test suite checks its 19 stocks, 45 flows, 138 auxiliaries, 182 constants, 12 scenarios, 32 model tests, baseline validation and simulation. Once fixture is committed, inspect financial/scenario sensitivities and evidence quality independently | Run live AI from an independently written brief, then test changes to tariffs and procurement assumptions against expected directional behaviour; domain expert review essential |

### Important boundaries

- SIR is a conservation-focused **population case**, not a demographic birth/death model. A later population-growth scenario should exercise endogenous births, deaths and resource limits.
- The Beer Game reference tests **response to increased desired inventory**, not a numerical proof of a bullwhip oscillation pattern.
- The workforce reference tests **internal conservation when external hiring and retirement are disabled**, not empirical realism of hiring or training duration; those still require real-world calibration.
- The user supplied `uk_electricity_supplier_gap3_notes_updated.json` on 26 October 2026 (529,497 bytes). It is the exact synthetic supplier source for this phase. To activate `tests/engine/phase5ElectricitySupplier.test.js`, copy the unchanged JSON to `tests/engine/fixtures/uk-electricity-supplier-gap3.json`, commit that pinned fixture and rerun the test. The suite is **skipped** until it is present; a skipped suite is not a pass. Its Notes contain the scenario and sourcing register. Research-grade realism and empirical calibration require a separate evidence review.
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

## Batch 2 — Human-reviewed live AI scorecard

Deterministic model tests do **not** establish that the LLM can create sound models from a natural-language prompt. For that, save each *actual* LLM response, accepted model JSON and review observations. The scoring script is a bookkeeping checker, not an automated AI evaluator.

Run:

```powershell
npx vitest run tests/llm/phase5Scorecard.test.js
node scripts/phase5-scorecard.mjs path/to/phase5-trials.json
```

The JSON file is an array of trial records. Each record requires nonblank strings for `id`, `case`, `workflow`, `prompt`, `providerModel`, `appVersion`, `responsePath`, `modelPath` and `reviewer`. The paths must identify the genuine saved artifacts; **the checker does not verify their contents or file existence**.

Each record also has a `scores` object with the dimensions `structure`, `equations`, `behaviour`, `editSafety`, `transparency`, `usability`, manually assigned integers 0–2 (or `null` until checked). Its `gates` object has `validation`, `simulation`, `conservation`, `curatedDataPreserved` and `noInventedSources`: set each to `true` (verified passed), `false` (verified failed) or `null` (not checked). An inapplicable conservation gate needs an explicit reviewer justification outside the scorecard before being marked passed.

The script returns `pass` only if all six dimensions are scored, the total is at least 10/12, none scores zero, and all five gates are `true`. Any failed gate or insufficient score is `fail`; missing scores or unchecked gates yield `pending`; malformed or missing metadata yields `invalid`. A script pass is **not** external/predictive validation and should never substitute for expert inspection.

Required live trials: one fresh Describe run, one Interview → Promote → Describe handoff and one explicit edit request **per reference case**. Exercise **all three** Interview strategies in separate handoff trials. Save unsuccessful/retried attempts as well as successful proposals, rather than selecting only good outcomes. Do not mark unperformed trials as passing.

## How to run Batch 1

```powershell
npm ci
npx vitest run tests/engine/phase5ReferenceEvaluation.test.js tests/engine/phase5ElectricitySupplier.test.js tests/ui/describeHelpers.test.js
npm run test:engine
```

The account has previously experienced GitHub Actions budget failures; this PR's local tests must be checked and reported separately. Do not mark these tests as passing until actually run.

## Next work

1. Verify this PR's new deterministic tests locally; repair any discovered test defects.
2. Commit the exact user-supplied supplier JSON into `tests/engine/fixtures/uk-electricity-supplier-gap3.json`; execute its 32 embedded model tests and validate the claimed 12 scenario outcomes at both saved weekly dt and separately assessed dt=1/208. The fixed test suite must not be called passing while its fixture is absent.
3. Capture and score live AI results; distinguish model-generation errors from engine bugs and UX issues.
4. Keep all changes in small reviewable PRs, update #257 and require explicit merge approval.

## Attached supplier model — baseline details (26 October 2026)

The user-provided GAP3 model is a **synthetic** GB electricity-only retailer, not a validated company forecast. Its starting accounts are 250,000 across Default/Fixed/Prepay/SmartToU segments. The uploaded JSON includes 19 stocks, 45 flows, 138 auxiliaries, 182 constants, 602 causal links, one `seg` subscript range, 12 saved scenarios, 32 internal tests, 34 evidence records, 34 assumptions and 1,390 backing links. Default integration is five years with Euler and dt=1/52 year; its notes also report a separate dt=1/208 assessment. Do not silently change either.

Its notes report baseline end accounts near 264k, total margin £38.3m, lowest free cash £12.9m, lowest capital ratio 1.44, no failure; and a 2.5× price shock with 50% hedging that fails January 2028. These are **author-reported numbers**, not independently reproduced results, and are proposed targets for scenario regression checks once its JSON is pinned and executable. The 32 internal tests are model-authored assertions, so passing them alone is not independent validation.

Copy and commit the fixture from the user's upload before merging this PR:

```powershell
Copy-Item .\uk_electricity_supplier_gap3_notes_updated.json .\tests\engine\fixtures\uk-electricity-supplier-gap3.json
npx vitest run tests/engine/phase5ElectricitySupplier.test.js
# Confirm tests were executed, not skipped.
git add tests/engine/fixtures/uk-electricity-supplier-gap3.json
git commit -m "Pin UK supplier Phase 5 evaluation fixture"
git push
```

If the uploaded file is located elsewhere, change only the **source** path in Copy-Item, not the destination. Protect evidence and author Notes in the original fixture, rather than rewriting or normalizing the model to meet expectations.
