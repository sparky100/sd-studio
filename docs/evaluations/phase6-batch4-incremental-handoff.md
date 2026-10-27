# Phase 6 Batch 4 — Targeted editing and Interview handoff

This batch extends the Batch 3 mocked-provider UI tests, exercising **real Describe React event handlers** and the production incremental operation engine.

## Covered

- Targeted AI operation remains a preview until the user explicitly accepts; accepted edits preserve original evidence and assumptions.
- Reject discards the targeted edit without changing the source.
- Unsupported incremental operations fall back to full-model generation and preview.
- Operations introducing new validator errors fall back to the full-model generator.
- Repeated Send while a model request is pending does not initiate a duplicate call.
- Re-rendering an Interview handoff with the same ID does not trigger another model-builder call, and skips the incremental planner.

These complement existing lower-level coverage in `tests/ui/incrementalEdits.test.js` and `tests/ui/phase6DescribeWorkflow.test.jsx`.

**Limitations:** These are mocked-provider integration tests, not proof of live AI model quality. They cover the Describe component's `pendingPrompt` entry point rather than a real persisted Interview session or full tab-level navigation. Persisted chat sessions and database writes are not tested here. The production app retains explicit **Accept anyway** for invalid model proposals.

## Commands

```powershell
git fetch origin
git switch --track origin/test/phase6-batch4-incremental-handoff
npx vitest run --project ui tests/ui/phase6IncrementalWorkflow.test.jsx
npx vitest run --project ui tests/ui/incrementalEdits.test.js tests/ui/phase6DescribeWorkflow.test.jsx
npm run test:ui
```

No tests were run in this GitHub-editing session. Record pass/fail/skip counts and fix any issues before merging.

## Next

Phase 6 final release gates: aggregate relevant suites, analyse uncovered failure paths, ensure deterministic runs, identify warnings versus blocking validation by policy, and document CI requirements. Phase 5 live model-quality scoring remains open.
