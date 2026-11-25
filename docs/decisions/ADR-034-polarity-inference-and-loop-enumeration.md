# ADR-034: Polarity Inference & Loop Enumeration/Dedup

**Status:** Accepted
**Date:** August 2026

## Context

FN-16 + CR-12 (August 2026 review, Phase 4): `equationCausalLinks.js`
synced every equation-derived causal link with a hard-coded `polarity: '+'`,
so any model built primarily through equations (rather than hand-drawn and
hand-polarity-edited causal links) systematically misclassified its
balancing loops. Separately, `detectLoops` (`loops.js`) had two related
correctness gaps: classification re-searched adjacency for "some edge to
this target" after the DFS had already run, which could pick the wrong one
of two parallel edges between the same node pair (e.g. a stock→flow pair
carrying both the implicit positive pipe edge and an explicit negative
causal link); and cycle dedup keyed on sorted node membership, collapsing
two genuinely distinct elementary cycles that happen to share the same
node set into whichever one discovery order kept.

## Decision

### Polarity inference (`polarityInference.js`)

`inferPolarity(ast, refName, constantValues)` → `'+' | '-' | 'unknown'` —
conservative symbolic sign of ∂equation/∂refName, walking the same AST
shape `equations.js`'s parser produces. `'unknown'` is a first-class
answer, never a guess:

- **Additive** (`+`/`-`): propagates a determinate sign only when `refName`
  appears in exactly one side — appearing on both sides is `'unknown'`
  (could cancel, e.g. `a - a`).
- **Multiplicative** (`*`/`/`): needs the OTHER (non-`refName`) factor's own
  sign, answered by a separate `valueSign()` helper that only trusts two
  cases — a numeric literal, or a constant whose value the caller passes in
  (`constantValuesByName(model.constants)` — stocks/flows/auxiliaries vary
  at runtime and are never treated as sign-known). `refName` in a divisor
  flips the combination (increasing a positive divisor shrinks the
  quotient); `refName` on both sides of `*`/`/` is `'unknown'` (nonlinear).
- **Everything else** — `MIN`/`MAX`/table functions/`IF_THEN_ELSE`/any other
  `Call`, exponentiation, comparisons, `AND`/`OR`/`NOT` — is `'unknown'`
  whenever `refName` is referenced inside. Deliberately wide: a wrong
  `'+'`/`'-'` is worse than an honest "can't tell".

**Consumers**, all agreeing on the same inference:

1. `syncCausalLinksForEquation` sets the inferred polarity on links it
   creates when determinate, falling back to `'+'` (the pre-4B blanket
   default, now an honest "couldn't tell" rather than a guess dressed up
   as an answer) only when `'unknown'`. Existing links are never mutated —
   sync stays add-only, unchanged from its pre-4B contract.
2. The validator's new **W23** warns when a link's *stored* polarity
   contradicts a *determinate* inference from its target's default
   equation — "the equation for 'X' implies '−' here" — phrased as a
   possibility, not an accusation, the same neutral spirit as 3J's W22
   drift check (and for the identical underlying reason: a stored polarity
   could be hand-set-and-correct with a coincidentally-stale equation, or
   the reverse — there's no provenance to tell which). `'unknown'`
   inferences never warn.
3. `InspectorPanel`'s Link Inspector shows "Equation suggests 'X' here"
   with a one-click Accept next to the existing polarity `<select>`
   (2C/2D's keyboard-reachable control), using the identical inference —
   so the sync default, the scorecard warning, and the manual-edit
   affordance can never disagree with each other.

### Loop enumeration & dedup (`loops.js`)

The DFS now tracks the **edge objects** actually traversed (`edgeStack`,
parallel to the existing node `stack`, invariant-checked to stay the same
length at every recursive call) — a recorded cycle carries both
`nodeIds` and `edges`, so classification counts polarity over edges that
were genuinely walked, never a second `.find()` search that could resolve
a parallel edge ambiguously. Dedup keys on the sorted edge-id set
(exactly what `stableId` already encodes) instead of the node-id set, so
two distinct elementary cycles sharing a node set both survive.

**Verified: no `backingLinks` migration needed.** A loop's `stableId` is
purely a function of its own edges. For the ordinary case — exactly one
elementary cycle per node set, the overwhelming majority of real models —
edge-based dedup is a complete no-op (same edges found, same `stableId`
computed); every one of `loops.test.js`'s 14 pre-existing cases (covering
this common case) passes unmodified. The only behavioural change is
*additive*: a node-set collision that used to silently drop one of two
real, distinct loops now reports both, each under its own edges-derived
identity that never existed as a target before — nothing could have had a
`backingLink` pointing at an identity that was previously never surfaced.

**Scope cut, deliberate:** full elementary-cycle enumeration (Johnson's
algorithm) was **not** adopted. The current approach — one DFS run per
candidate start node, guarded by a `visited` set — is not guaranteed to
enumerate every elementary cycle in a graph with multiple cycles sharing
nodes across more than one structure: if a start node's traversal happens
to exhaust (mark visited) a shared node via a non-cycle-closing branch
before an alternate branch that would have closed a different cycle
through it, that cycle can go unfound, and only surfaces at all if some
*other* start node's run happens to reach it via a different edge order.
Verified concretely (a regression test pins the exact count): a fully
bidirectional 3-node triangle has 5 real elementary cycles but this
approach finds only 4. Every cycle it *does* report is classified
correctly (the CR-12 fix above); the residual risk is a possible false
**negative** (a real loop never surfacing), never a false positive or a
misclassification. Documented in `loops.js`'s own header rather than
silently left, per the review's "document or fix" framing — Johnson's
algorithm (~80 lines) is a tracked follow-up if this proves to bite in
practice on real models, not a Phase 4 blocker.

## Consequences

- A model built purely through equations (no manual causal-link polarity
  editing) now gets trustworthy R/B loop classification wherever the
  underlying equations are linear enough to sign-check — the exact
  prerequisite 4G's loop-dominance analysis and 4I's AI grounding both
  build on.
- Purely additive at the data-shape level — no new fields, no
  engine-version bump (polarity inference and loop enumeration are
  analysis-layer, not simulation semantics).
- Tests: `polarityInference4B.test.js` (27 — the inference rule table,
  including hand-verified sign-flip math for the divisor case);
  `equationCausalLinks.test.js` (+5 — inferred-polarity sync, add-only
  contract preserved); `validator.js`'s W23 tests in
  `modelHealth3J.test.js` (+4); `loops.test.js` (+4 CR-12 cases, including
  the pinned enumeration-gap count); `InspectorPanel.test.jsx` (+5 — the
  Accept affordance).

## November 2026: preserve polarity uncertainty

After #377 removed initialization-only feedback edges, polarity inference also
propagates monotonic signs through MIN/MAX and the input of delays/smooths.
Dependencies through time/initialization arguments remain unknown. Model context
can prove factor signs from non-negative stocks and sums/products/quotients of
known-sign values; initial values never establish a stock's runtime sign. These
are weak directions: an influence can be flat at a clamp or a zero factor.

Unknown is stored on synced arrows, with `polaritySource: 'equation'`. Loops retain
their IDs and stable IDs, but have `polarityUncertain`, `unsignedLinkIds` and a
qualified label such as `R1?`. The R/B buckets remain provisional for compatibility.
Design, dominance and Structure findings expose this uncertainty. Explicit sign
edits set `polaritySource: 'manual'`; accepting equation inference restores the
equation source. The drift warning offers an undoable bulk refresh through the
normal model edit path. It preserves manual signs and includes legacy arrows
whose provenance is unavailable; the button explains that migration boundary.

The original amendment compared signed dominance shares with structural R/B
classification. That comparison is withdrawn: stock-link scores contain the
change in net flow in their denominator, and delay scores contain transient
stage responses. Their signs can reverse while causal directions stay fixed.
A signed dominance score is not an independent measurement of loop polarity.
The misleading disagreement intervals and arrow-review message are removed;
the equation-based W23 drift check and explicit polarity uncertainty remain.
Full analysis preserves the same uncertainty metadata. Its equation-only graph
and Design's graph (which also permits conceptual drawn links) remain distinct.

W12 names dependency endpoints and includes equation-only dependencies, using the
existing synthetic edge IDs for backing targets. Such findings open the consumer
when no arrow exists. Backing-target resolution is independent of the loop search
cap. Truncated loop counts remain lower bounds; evidence gaps remain in Evidence.

W12 skips a flow's edges into its own stocks (`__pipe__{flow}__out` and
`__pipe__{flow}__feedback`). They are stock-flow accounting, true by definition,
and no drawn arrow exists to attach a record to, so they produced one
unanswerable warning per flow in a loop (21 on the supplier essence model).
The flow's inputs, including `__pipe__{flow}__in`, are still checked. Backing
links on the accounting edges still resolve and still count for W13.

### November 2026: bounded factors and repeated effects

The GB electricity model exposed remaining gaps after #378. Value-domain proofs
now retain intervals through sums, differences, products, nonzero quotients,
MIN/MAX, EXP and reductions. This proves factors such as `1 - retention_response`
nonnegative when the response is capped at one. Array constants use the union of
their element values; explicit indices use their element's bounds. Auxiliary and
flow bounds include every override, with unreadable overrides preventing a proof.
Stock bounds still come only from `nonNegative`, never their initial values.

Repeated additive/product effects are combined when their directions agree;
opposing effects and a reference in both sides of division remain unknown.
SUM/MEAN/VMIN/VMAX and EXP preserve direction. XIDZ/ZIDZ use quotient direction
when the denominator is proved nonzero, or for numerator-only effects with a
known weak denominator sign and source-independent fallback. Denominator effects
across a possible zero guard remain unknown because the fallback can introduce
a discontinuity. Exactly zero effects remain unsigned in the public API.

Loop cache keys include constant magnitudes, array values and override formulas:
changing a parameter from 0.5 to 2 can reverse `1 - parameter` without changing
the parameter's own sign. Canvas movement still reuses cached analysis.

Existing inferred arrows can be updated through **Update arrow polarities from
equations** in Health. Explicit manual assertions are preserved. These are
structural proofs at the current parameter settings, not sampled numerical
derivatives or a claim that indirect feedback has the same direction.

### November 2026: table function variables and links the equations don't contain

A review of loop identification after the gap-closing pipeline fix found two
places where Design's loop list did not match the equations the model runs.

**Standalone table functions are nodes.** A Table variable or imported XMILE
graphical function (`inputVariableId` set, read by name) was not a node of the
loop graph, so every loop through one was missing. Population Collapse lost
both of its resource loops through *Effect of Resources* and *Effect of
Depletion on Carrying Capacity*. The table is now a node: input → table, signed
by the curve's shape, then table → each equation that reads it. A curve is `+`
when every curve (default and per-element overrides) is non-decreasing and one
rises, `-` when every one is non-increasing and one falls, otherwise unknown
(flat, a peak or trough, or curves that disagree). `LOOKUP(table, x)` uses the
same shape for `x`'s direction. The run does not record a table variable's
value, so both dominance analyses score it as an auxiliary `LOOKUP(table,
input)` whose series is the curve read at the input's recorded values, exactly
what the integrator computed (`withTableVariables`).

**A drawn link the equations don't contain closes no loop.** A drawn link into
a flow or auxiliary whose readable equation reads at least one variable, but
not the link's source, is not a path the model can feed back along. It is no
longer an edge, and `detectLoops` lists it in `staleLinkIds`. The same holds
for a drawn link into a constant. A sketch keeps its drawn links: a target with
no equation yet, a placeholder that reads no variable (the `0` a pattern starts
with), or an unreadable equation. A drawn arrow into a stock is kept, as
`loopsInitialValue` already pins. Design still shows the arrow; causal link
basis labels it "Check relationship".

The loop cache key now includes each table function's input and curves, which
sign the links through it. None of the electricity models in the project
(supplier v2, essence, pathways, pricing, GB key loops v7) change: they read
tables only through `LOOKUP` and have no stale drawn links.
