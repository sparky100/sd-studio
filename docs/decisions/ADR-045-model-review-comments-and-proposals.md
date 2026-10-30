# ADR-045: Model Review — Anchored Comments and Change Proposals

**Status:** Proposed
**Date:** October 2026

## Context

Loop can now publish a model so that anyone can read it and run it
(ADR-039), with its cases, notes, evidence and causal links on the page.
The point of publishing, in Simon's words, is that "people can validate
and understand them, change them if they wish". Black-box models do not
inform a debate.

Today a reader can do the first two of those and not the third. A reader
who thinks an assumption is wrong has three options, and none of them
reach the author inside the model:

- **Make a copy** (the public library's "Make a copy", or "Open in Loop"
  from a simulator). The copy has no link back to the source. Whatever
  the reader changes is invisible to the author.
- **Become a collaborator** (ADR-011). That needs an invite, and an editor
  changes the author's model directly. There is no review step between a
  change and the model, only a conflict dialog (ADR-023) if two saves
  collide.
- **Write somewhere else** — an email, a LinkedIn comment — which loses the
  anchor. "Your wholesale price looks high" does not say which constant,
  which evidence record, or which scenario.

Nothing in Loop stores a comment. There is no table for one and no UI.

The modelling gap is not another engine feature. It is that a model has
no way to be **challenged** in its own terms: on a named variable, an
assumption, an evidence record or a case, with an alternative the author
can run and compare.

### What already exists to build on

- **Stable ids** on every variable, scenario, evidence record, assumption
  and causal link (`model.evidence`, `model.assumptions`,
  `model.backingLinks`). ADR-039 already stores exposed lists as ids so
  renames do not break them. Comments can anchor the same way.
- **A structural diff**, `diffModels(current, candidate)` in
  `src/ui/ai-designer/describeHelpers.js`, used today to review the AI
  designer's proposed model. It covers every collection, including
  evidence and assumptions.
- **Scenarios** (`sd_scenarios`) and the scenario comparison view. A
  proposed change to inputs is a scenario.
- **`row_version`** on `sd_models` (ADR-023), which gives a proposal a
  precise base to diff against.
- **Copy with provenance** is already designed for the sub-model library
  (ADR-042 Phase 3: `source = { libraryId, version, contentHash }`). A
  proposal is the same idea at model scale.
- **The shared `profiles` table** (ADR-012), which gives a display name for
  a comment's author.

## Options

### Option A — Anchored comments only

Threads attached to a model element, resolved by the author. Readers can
say what they think is wrong, precisely, but cannot show an alternative.

Cheap and useful, but it leaves the burden of change on the author, and
"I think this is too high" is weaker than "here is the run with 0.8
instead of 1.2, and here is my source".

### Option B — Comments, then proposals (recommended)

Comments first, then two kinds of proposal, which are the "change it"
half:

1. **Case proposals.** A reader moves the published inputs, or edits
   constants, and submits the result as a proposed scenario with a
   rationale and, optionally, a cited source. The author runs it beside
   the base case and adopts it as a scenario, or replies and declines.
   This needs no structural merge: a scenario is a set of overrides.
2. **Model proposals.** A reader takes a *linked* copy, changes structure,
   formulas or evidence, and submits it. The author sees a structural
   diff against the version the copy was taken from, and the two runs
   side by side, and accepts changes item by item.

This is the "pull request for models" pattern, with the review anchored
to model elements rather than lines of text.

### Option C — Live co-editing

Presence, cursors and a CRDT over the model JSON, as ADR-011 Phase B
described. It is a large architectural addition (no realtime or CRDT is
in the codebase), and it solves a different problem: two trusted people
editing at once. It does nothing for an outside reader who wants to
challenge an assumption, which is the gap. Not recommended now, and not
foreclosed.

## Decision (proposed)

Adopt Option B, delivered in three phases. Each phase is useful alone.

### Phase 1 — Anchored comments

**Table.** `sd_model_comments`:

```sql
sd_model_comments (
  id uuid primary key,
  model_id uuid references sd_models on delete cascade,
  thread_id uuid,              -- null for a thread's first comment
  author_id uuid references auth.users,
  anchor_kind text check (anchor_kind in
    ('model','variable','evidence','assumption','scenario','causal_link','output',
     'proposal')),
  anchor_id text,              -- element id; null for 'model'
  anchor_label text,           -- name when posted, shown if the element is deleted
  base_row_version int,        -- sd_models.row_version when posted
  body text,                   -- plain Markdown, length-capped
  status text check (status in ('open','resolved')) default 'open',
  resolved_by uuid, resolved_at timestamptz,
  created_at timestamptz, edited_at timestamptz
)
```

**Anchors are ids, not names**, as in ADR-039. If the element is renamed,
the thread follows it. If it is deleted, the thread stays, marked
*outdated*, showing `anchor_label`. If the model has changed since the
comment (`base_row_version` behind the current one), the thread says so,
so the author knows a comment may already be answered.

**Who can comment** (RLS, through one helper as ADR-011 did):

- The owner and any collaborator (viewer or editor) on any model.
- Any signed-in user on a model that is `is_public` or has an enabled
  published simulator — so the published page can carry a "Comment"
  action that sends a visitor through sign-in.
- **Not anonymous visitors.** A published page has no account by design
  (ADR-039), and that stays true for reading. Writing needs an identity,
  both for spam and because a challenge is worth more with a name on it.

Authors edit or delete their own comments. The model owner resolves,
reopens, or hides any comment on their model. Platform admin does not
grant moderation rights over someone else's model (ADR-012 rule 4).

**Where comments appear.**

- In the editor: a count badge on each element with open threads, a
  thread panel in the Inspector, and a model-level "Review" list (open,
  resolved, outdated) that jumps to each anchor.
- On the published simulator: threads on exposed parameters, outputs,
  cases and evidence. Whether they are shown publicly is the owner's
  choice per simulator (`show_comments`), off by default, so publishing
  does not silently become publishing a discussion.

**No notifications in Phase 1** beyond an unread count on the model card.
Email needs a sending service Loop does not have.

### Phase 2 — Case proposals

**Table.** `sd_model_proposals`, shared with Phase 3:

```sql
sd_model_proposals (
  id uuid, model_id uuid, author_id uuid,
  kind text check (kind in ('case','model')),
  title text, rationale text,          -- the argument, in Markdown
  sources jsonb,                       -- citations, same shape as evidence records
  base_row_version int,
  overrides jsonb,                     -- kind = 'case': { variableId: value }
  proposed_model_id uuid,              -- kind = 'model': the linked copy
  status text check (status in ('open','accepted','partly_accepted','declined','withdrawn')),
  decided_by uuid, decided_at timestamptz, decision_note text,
  created_at timestamptz
)
```

A proposal has a comment thread (`anchor_kind = 'proposal'`), so the
argument happens next to the change.

**Submitting.** From the published simulator, after moving inputs:
"Propose this case", which asks for a title, the reasoning, and
optionally a source. From the editor, a reader without edit rights can
do the same with any constant. The overrides are stored as variable ids
and values, which is what a scenario already is.

**Reviewing.** The owner opens the proposal and sees the base case and
the proposed case run side by side, using the existing scenario
comparison, with each override listed against the base value and that
constant's evidence record. **Adopt** creates an `sd_scenarios` row
crediting the proposer. **Decline** requires a note. Neither changes the
base model's constants: a case proposal adds a case, it does not
overwrite the author's base assumptions. Changing the base is a model
proposal.

### Phase 3 — Model proposals

**Linked copy.** "Propose changes" makes a copy, like `duplicateModel`,
plus provenance on the copy: `source = { modelId, rowVersion }` and a
snapshot of the base `model_json` (or the `sd_model_versions` row it came
from), so the diff is against what the proposer actually started from.

**Submitting** records a proposal of kind `model` pointing at the copy.
The copy stays the proposer's model; the owner gets read access to it
for as long as the proposal is open.

**Reviewing.** The owner sees:

1. The structural diff, `diffModels(base, proposed)`, grouped by
   variables, evidence, assumptions, links and so on, with a field-level
   view of each changed item (formula before and after, evidence record
   before and after).
2. The runs side by side: base model and proposed model, on the same
   outputs.
3. A per-item **accept** check box. Accepting applies the chosen items
   onto the *current* model, not the base.

**Merging when the owner has moved on.** If the owner's model has changed
since the base, this is a three-way merge: base, current, proposed. Items
changed only by the proposer apply cleanly. Items changed on both sides
are shown as conflicts and the owner picks one, the same choice the
ADR-023 conflict dialog offers for a whole model. Before applying, the
current model is checkpointed in `sd_model_versions`, labelled with the
proposal, so an accepted proposal can be undone. The save itself goes
through the normal `row_version` compare-and-swap.

**The change log credits people.** An accepted proposal's id and author
are recorded on the version it creates, so the model's history shows who
challenged what, and why.

### Out of scope

- Live co-editing, presence and cursors (ADR-011 Phase B, Option C).
- Anonymous comments.
- Email or push notifications.
- Comments on individual run results or points on a chart.
- Proposals between two copies that are not linked by provenance.

## Consequences

**What this buys**

- A published model becomes something a reader can argue with in its own
  terms, which is the reason to publish it.
- The author keeps control. Nothing a reader does changes the model until
  the author accepts it, unlike giving them editor access.
- Disagreements are recorded against the element they are about, with
  the source the challenger relied on, which strengthens the evidence
  trail rather than living in email.

**Costs and risks**

- Two new tables and their RLS, which the current test suite cannot
  exercise (ADR-011 trade-off). Policies must be checked against a real
  project with owner, collaborator, signed-in stranger and anonymous
  sessions.
- Moderation is the owner's job. A popular public model can collect
  noise; hiding and resolving are the only tools in this ADR.
- The three-way merge in Phase 3 is the hard part. It works per element,
  which suits a model of named variables, but layout and causal-link
  positions will need a simple rule (take the owner's layout, add new
  nodes near their neighbours).
- Comments make `sd_models.row_version` matter to more people. A comment
  pinned to an old version is fine; a proposal against an old version
  needs the merge.

## Open questions for Simon

1. Should any signed-in user be able to comment on a public or published
   model, or only invited collaborators at first?
2. Should comments be visible on the published simulator page, or only
   to the author in the editor?
3. Is Phase 2 (case proposals from the published page) the right second
   step, before structural proposals?
