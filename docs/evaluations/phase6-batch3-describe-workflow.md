# Phase 6 Batch 3 — Describe UI proposal acceptance

Batch 3 exercises the actual React component `AIDesigner.jsx` with the external model-builder mocked, not just the pure functions.

New file: `tests/ui/phase6DescribeWorkflow.test.jsx`.

## Workflow gates

| Scenario | Observable invariant |
|---|---|
| Interview → Describe handoff | Full model-builder path; diff and readonly diagram are visible; Accept applies the effective, reviewed snapshot |
| AI reverses a promoted causal link and omits provenance | Reviewed proposal keeps elicited polarity, link ID, assumptions and backing links |
| Reject | Never calls `onChange`; clears pending proposal |
| Model changes after generation | Stale preview warning, disabled Accept and no save |
| Uncertain parameter guessed | Saving as an assumption is an explicit opt-in and can be deselected |
| AI returns invalid equation | Error appears and ordinary Accept is replaced by **Accept anyway**; Reject still leaves model alone |
| AI sends invalid JSON twice | No preview; no model write |

The tests do not use live AI services and do not assert the user's database has been written; they verify the `onChange` boundary. They do exercise the actual production UI handlers with a mocked provider response.

## Important qualification

The product **intentionally permits** accepting a model with validation errors via **Accept anyway**. A passing test suite must not be described as proving all invalid AI outputs are blocked. If Phase 6 later changes that policy, it requires a separate product decision and a new test.

## Run locally

```powershell
git fetch origin
git switch --track origin/test/phase6-batch3-preview-acceptance
npx vitest run --project ui tests/ui/phase6DescribeWorkflow.test.jsx
npx vitest run --project ui tests/ui/AIDesigner.test.jsx tests/ui/phase6AIRegressionContracts.test.js
npm run test:ui
```

Report all failures and skipped cases. Tests were authored through the GitHub connection; execution on the user's local machine is still required before merging. Keep this PR draft until the acceptance workflow is verified.

## Later coverage

- Separate tests for short incremental operations and explicit user approval.
- Cross-tab Interview promotion from component to Describe and back, not only pending-prompt invocation.
- Provider retries, cancellation/duplicate submissions and error-state cleanup in browser integration tests.
- Optional real persistence smoke tests in an isolated database.

No runtime changes, model changes, or prompt changes are included.
