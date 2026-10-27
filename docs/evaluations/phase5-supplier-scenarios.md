# Phase 5 — UK electricity supplier scenario acceptance (batch 2)

This test uses the **pinned, unchanged** `tests/engine/fixtures/uk-electricity-supplier-gap3.json`, merged via PR #279. It intentionally checks relationships not the 32 embedded model test expected values.

## Included scenario comparisons

- Baseline (no intervention): no supplier failure.
- Saved **1. Price shock**: rising forward-market collateral against baseline; lower minimum free cash; facility draw, but survival.
- Saved **2. Price shock, under-hedged**: supplier failure, fewer ending customers and lower minimum capital ratio than the fully hedged shock case.
- Saved **11. Price shock, no borrowing**: failure, negative free cash and zero borrowing.

All saved overrides must resolve against actual constants; all variants must independently pass `validate()` before simulation. The original pinned model's constants must remain unchanged. All tested output series must be finite.

These are **predeclared directional hypotheses** based on the intended business mechanisms and author notes, not observations from new runs and **not empirical validation**. If one fails, investigate whether the assumption, implementation, or expected effect is wrong; do not blindly change the model to make a test green.

The notes also report approximate scenario outcomes (e.g. baseline end accounts ~264k, shock peak collateral £35.6m, under-hedged failure around January 2028, no-borrowing failure around February 2028). This batch deliberately **does not** pin those exact values: timesteps and scenario discretisation can change thresholds. A subsequent independently calibrated numerical comparison should calculate tolerances and time-of-failure accuracy explicitly.

## Execute

```powershell
git fetch origin
git switch --track origin/test/phase5-supplier-scenario-verification
npx vitest run tests/engine/phase5SupplierScenarios.test.js
```

The 4 full runs can take over a minute. The scenario test has a local 240-second timeout; no global Vitest timeout change is required. Record all test output, including failed expectations, before accepting the PR.

## Still outstanding

1. Sensitivity / timestep convergence between saved `dt=1/52` and author-assessed `dt=1/208`. The supplier notes explicitly distinguish these timesteps.
2. Independent scrutiny of credit-balance liability accounting, collateral assumptions, financing and price-cap implementation.
3. Evidence and calibration audit; author-cited records are not independent verification.
4. Real Interview/Describe responses and an objective evaluation rubric, with reproducible prompts and raw outputs.

Passing this suite does **not** establish that the AI can generate the model, nor that the simulated supplier accurately predicts any real firm.
