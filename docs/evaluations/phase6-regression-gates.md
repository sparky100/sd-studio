# Phase 6 — AI reliability and regression gates

Phase 6 follows Phase 5's deterministic reference models (PR #271). Phase 5 **live LLM quality assessment is still outstanding**; completing these regression contracts does not substitute for that assessment.

## Batch 1: provider-free acceptance boundary

New test: `tests/ui/phase6AIRegressionContracts.test.js`.

The acceptance boundary is: **untrusted AI JSON → normalization → effective proposal and visible diff → validation and quick run → explicit user acceptance**.

Gates exercised:
- Curated user records (evidence, assumptions, reference modes, open questions, backing links, test definitions, output sections, loop names) survive Describe edits unchanged.
- Existing sub-model registries and unmodified variable port flags survive.
- Equations legitimately changed by an AI remain changed and visible in the preview diff.
- Interview's elicited causal relationship and its backing-link target ID are not silently rewritten by an opposite-polarity AI edge.
- The original model is not mutated while a proposal is prepared or validated.
- An invalid AI equation does not acquire a successful quick-run status.
- Malformed JSON is rejected, not silently interpreted as a valid model.
- Variable-name prefix normalization is idempotent.
- Invalid time settings are rejected before the engine runs.

These checks test **deterministic code**, not the reliability of model answers from a live language model.

## How to verify

```powershell
npm ci
npx vitest run --project ui tests/ui/phase6AIRegressionContracts.test.js tests/ui/describeHelpers.test.js tests/ui/preservedFields.test.js
npx vitest run --project engine tests/engine/phase5ReferenceEvaluation.test.js tests/engine/phase5ElectricitySupplier.test.js
```

If the `preservedFields.test.js` location has been renamed, use `npm run test:ui` for all UI tests. Ensure the electricity supplier's fixture suite actually executes rather than reporting skipped tests.

Before merging, run `npm run test:ui` and `npm run test:engine`. Log pass/fail counts, duration, skipped cases, and test environment. CI failures due to GitHub Actions budget are not evidence that tests themselves failed.

## Subsequent batches

1. **Coverage matrix**: connect each failure class to at least one deterministic test (syntax; units; structural refs; subscript element edits; preserved evidence; causal provenance; incomplete interview; execution errors; numeric instability; time settings).
2. **Mutation tests**: inject specific realistic LLM mistakes into each of the reference models and require failure or a clearly signalled warning. In particular, malformed subscript overrides and orphaned backing links deserve dedicated tests.
3. **Full application workflow**: exercise the actual preview / accept / reject controls in the UI and verify accepted JSON exactly matches the reviewed effective proposal. Add integration tests with provider calls mocked.
4. **Live AI scorecard**: record provider/model versions, prompts, outputs, and independent scores as described in `docs/evaluations/phase5-reference-evaluation.md`.
5. **Release gate**: when verified, add a reliable, focused CI workflow with explicit prerequisites (including account billing/quota), and distinguish mandatory fast regressions from heavy UK supplier simulation.

## Scope / non-goals

No changes to model semantics, user prompts, simulator mathematics, or evidence. No attempt to make a 100%-reliable AI promise. The new checks protect against regressions already demonstrated or well-specified; they do not prove that a model's assumptions represent the real world.
