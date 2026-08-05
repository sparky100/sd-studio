# ADR-022: Warn-Then-Delete Cascade for Variable Deletion

## Status
Accepted

## Context
Deleting a variable used to be a hard stop: `findVariableReferences` treated *every* kind of reference the same, and if the variable was referenced anywhere — an equation, a causal link, a reference mode, a goal, a table-function input — the delete was refused with a "Can't delete" dialog. The user had to manually chase down and remove each referencing item, one by one, before retrying.

That hard-block was frustrating in practice because the reference kinds are not equal. An equation referencing a deleted variable leaves a genuinely broken model (an undefined identifier the validator flags as E2/E3). But a causal link, reference mode, goal, or table-function input is structural: it is meaningless without the variable it points at, and deleting it is a recoverable, mechanical cleanup — not a modelling error. Requiring manual removal of those before the variable itself could go was pure friction.

## Decision
Split references into two groups and change the delete flow from *block* to *warn-then-delete*:

1. **Breaking** — equation references (including `LOOKUP(...)` name references and `initialEquation`). There is no safe automatic fix, so the UI lists them and requires explicit consent before deleting: a "Delete anyway?" warning dialog whose confirm button is labelled **Delete anyway**.
2. **Cascade** — causal links, reference modes, goals, table-function inputs, backing links, and ghost placements. `resolveNodesDelete` removes them automatically as part of the delete, and the dialog surfaces them as a "This will also remove: …" summary so nothing is silent.

Key points:

- `classifyVariableReferences` / `planVariableDelete` / `cascadeSummary` in `src/engine/variableUsage.js` produce the pre-delete picture; `resolveNodesDelete` remains the single source of truth for what the cascade actually removes.
- `planVariableDelete` only flags a variable when its *equations* are referenced — structural references never block, they just confirm.
- A variable with nothing else affected deletes immediately, no dialog.
- The old `BlockedDeleteDialog.jsx` was renamed (via `git mv`) to `ConfirmDeleteDialog.jsx` and rewired: `items` non-empty renders the "Delete anyway?" warning with clickable equation rows; `items` empty renders a lighter "Delete?" confirm that still lists the cascade.
- All three editors converge on the same path: the visual designer's `confirmOrDelete` (Inspector button, context menu, selection-toolbar bulk delete, and React Flow keyboard delete via `onBeforeDelete`), `FormsEditor.handleDelete`, and `TableTab.tryDeleteVariable` all call `planVariableDelete` and confirm via `ConfirmDeleteDialog`, then apply `resolveNodesDelete`.
- Ghost placements never block: deleting a ghost removes only that `graph.ghosts` entry, never the variable or its references. Deleting a primary always strips its ghost entries too.
- Backing links are cascaded transitively: a backing link aimed at a removed causal link or reference mode goes with it, not just one aimed at the variable itself.
- Deleting still leaves the variables' *own* equations (the ones that reference the target) untouched; those become the validator's E2/E3 undefined-identifier errors until edited, as the dialog's warning text states.

## Consequences
- One click can now delete a variable and clean up everything structural around it, instead of a multi-step manual scrub.
- The only case that still demands deliberate action is breaking an equation — the right thing to warn about.
- `BlockedDeleteDialog` and its `blockedDelete` state are gone from the codebase; the git history preserves the rename.
- No change to delete *semantics* — only to how much the UI insists before applying them. `resolveNodesDelete` already contained the cascade logic; this work widened it (reference modes, goals, backing links, table-function input nulling) and made the dialogs reflect it.

## Notes
- Experiment output selections and scenario/sensitivity overrides remain intentionally out of scope for the cascade — a stale id there already degrades to "silently ignored", not a broken reference (see `variableUsage.js` header).
- Evidence/assumption records themselves stay orphaned when a backing link is removed — `W14` covers the unresolved reference, and records can be re-attached. Backing-link removal is the cascade; record deletion stays a separate, deliberate action.
