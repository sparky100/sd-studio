# Phase 6 Batch 2 — Mutation evaluation

This suite deliberately changes **copies** of canonical models and checks whether the AI proposal boundary, production validator, or a reference-model *semantic oracle* catches the fault.

New file: `tests/engine/phase6MutationEvaluation.test.js`.

## Detection matrix

| Reference | Mutation | Expected signal | Mechanism |
|---|---|---|---|
| SIR, inventory, workforce | Unknown parameter in flow equation | Blocking validation error and refused run | Production validator / engine |
| SIR, inventory | Malformed expression | Blocking parse error and failed quick-run | Production validator / preview |
| SIR | Reverse susceptible → infected transfer | Reference topology assertion fails | **Semantic oracle, not generic validator** |
| Inventory | Receive supply from inventory rather than supply line | Reference topology assertion fails | **Semantic oracle, not generic validator** |
| SIR | Rate denominator years when time unit is weeks | Advisory unit mismatch; no claim of run-block | Production unit warnings |
| Electricity supplier | Unknown market-price input | Blocking error; original sources unchanged | Production validator |
| Electricity supplier | Unknown input in subscripted demand equation | Blocking error; original equation unchanged | Production validator |
| Electricity supplier | Drop curated sources and links from AI response | Records restored without inventing evidence | Production proposal helper |

These tests assert failures on **intentional mutations**, not on the reference models. They are provider-free; they **do not** establish that a live AI can identify conceptual faults without known expectations. The supplier test uses the real pinned fixture, but it does not rerun the five-year supplier simulation for every mutation.

## Verification

```powershell
git fetch origin
git switch --track origin/test/phase6-batch2-mutation-evaluation
npm ci
npx vitest run --project engine tests/engine/phase6MutationEvaluation.test.js
npx vitest run --project engine tests/engine/phase5ReferenceEvaluation.test.js tests/engine/phase5ElectricitySupplier.test.js
npm run test:engine
```

If already on the branch, `git pull` instead of repeating `git switch --track`.

**Record whether tests passed, failed or were skipped.** They have not been executed locally as part of creating this PR. The supplier fixture must exist (it is already in main); missing it should produce a test failure rather than a false pass.

## Known limits and next batch

- A swapped but syntactically valid stock-flow endpoint can pass ordinary model validation. An independently specified topology check or behavioural invariant is necessary.
- Unit mismatches currently warn rather than block, by design. Warnings should appear clearly in the proposal review UI.
- The case does not yet mutate element-specific `exceptEquations` or backing-link target IDs; add those after confirming current validator behaviour, so tests expose actual gaps rather than asserting nonexistent protections.
- Next: mock provider responses through the real Describe/Interview preview and accept/reject UI; ensure reviewed proposal equals accepted model. Maintain separate live LLM model-quality assessments from Phase 5.
