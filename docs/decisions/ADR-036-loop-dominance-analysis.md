# ADR-036: Loop Dominance Analysis

**Status:** Accepted (the subscripted-model gate is superseded by ADR-041)
**Date:** August 2026

## Context

FN-11 (August 2026 review, Phase 4), the "Loops That Matter" (LTM) gap: the
model can already detect and classify feedback loops (`loops.js`, corrected
in 4B/ADR-034) but has no notion of *which* loop is actually driving
behaviour at any given moment. For a model with several R/B loops — the
common case past a handful of variables — "why did the curve bend there?"
has no answer besides eyeballing the diagram. Scheduled deliberately after
4B: dominance scores are attributed over 4B's corrected loop enumeration
and don't depend on user-drawn polarities being right, which is exactly the
dependency the review names as what LTM's method fixes.

## Decision

### Post-run reconstruction, not an integrator change

`loopDominance.js` computes dominance entirely from a **finished** `result`
(its recorded `timeSeries`/`timeAxis`) plus the model's parsed equations —
no integrator changes, no engine-version bump, and it works on any result
including a saved run (a 4A comparison ride-along for free, not built here
but structurally available). Between consecutive recorded steps `t → t+1`,
for each dependency edge `x → z` (z an aux/flow with an equation, x one of
its referenced inputs): re-evaluate z's equation with every input at its
step-`t` value **except x**, which is advanced to its step-`t+1` value. The
link score is `|Δz_x| / Σ over inputs |Δz_·|` — x's share of z's total
observed movement, guarded to `0` (never `NaN`) when the denominator is 0
(a genuinely static step). Flow→stock and stock→flow pipe edges use a
separate, analytic rule instead of equation re-evaluation: a flow's share
of its stock's net change is `|flow| / Σ|flows connected to that stock|`
(`dt` is common to every flow at a given stock/interval and cancels). Every
edge loops.js enumerates gets a score this way — `causalLinks`-sourced
edges via equation attribution, every `__pipe__`-prefixed edge (in/out/
feedback alike) via the flow-share rule, matching the loop enumeration's
own edge taxonomy exactly.

A loop's raw score per interval is the **product** of its edges' scores
(LTM's own composition rule); loop shares are the raw scores normalised
across every loop in the model, again guarded to `0` (not `NaN`) when every
loop's raw score is `0` for that interval. The dominant loop is whichever
has the highest non-null share.

### Recorded-interval attribution, honestly labelled — not a hidden re-run

With `SAVEPER > DT` (3D/ADR — variable save cadence), the reconstruction
necessarily attributes across the *recorded* interval, which is coarser
than the actual integration step. Rather than silently re-running the
model at `savePer = dt` behind the scenes (expensive, and surprising if a
user expects the displayed dominance to match the displayed chart's own
resolution), scores are computed at the resolution the result was actually
recorded at, full stop — the UI doesn't claim finer resolution than it has.
A "recompute at full resolution" re-run is a reasonable follow-up, not
built here.

### Scope boundary: subscripted models are an honest gate, not a guess

Full-reduction aggregations (`SUM`/`MEAN`/`VMAX`/`VMIN` across a subscript
range) make *element-level* attribution genuinely hard — which element's
change should a scalar aggregate's movement be attributed to, when the
aggregate itself erases per-element identity? Rather than guess, any model
with a single subscripted stock/flow/auxiliary/constant is reported
`unsupported: 'subscripted'` up front — `loops: []`, `intervals: []` — a
clean, honest "not yet" rather than a wrong per-element (or silently
scalar-only) answer. Extending to per-element attribution on
non-aggregating subscripted equations is a reasonable future increment,
not attempted here.

### Scope boundary: DELAY/INITIAL/stochastic equations are excluded, per-variable

An equation using `DELAY1`/`DELAY3`/`SMOOTH`/`SMOOTH3`/`DELAY_FIXED`/
`INITIAL`/`TREND`/`FORECAST`/`NPV`/`SAMPLE_IF_TRUE` (detected via the
existing `usesDelayOrInitial`) or a stochastic function (`usesStochastic`)
depends on integrator-internal state — a delay pipeline's captured history,
an actual RNG draw — that a post-run snapshot cannot reconstruct;
re-evaluating it here would silently produce a *different* number than
what really happened during the run. Any such variable's equation is
excluded from the reconstructable set up front (`ctx.astById`); a loop
that routes through it gets a `null` score for every interval — reported
honestly as "not computable," never a manufactured number, and never
crashes the rest of the computation (other loops in the same model still
score normally). `LOOKUP(table, x)` calls are deliberately **not**
excluded — a table function's `xyData` is static, no integrator state is
involved, so it reconstructs exactly as long as the scope carries
`__tableFunctions` (it does).

### Product-of-edges can create single-interval "flicker" at a crossing — documented, not hidden

Because equation attribution measures *actual observed movement* between
two recorded steps, an interval where an input happens to be exactly flat
(a coincidence at a crossing point, not a general property) legitimately
scores that edge `0` for that one interval, even though the input clearly
determines the variable's baseline value. This can produce a single-step
"flicker" right at a dominance crossing before settling — an honest
artifact of a discrete, interval-local method, not a bug to paper over.
The regression fixture (`loopDominance4G.test.js`) was deliberately tuned
to avoid landing exactly on this knife-edge so the pinned flip interval is
unambiguous, but the underlying behaviour is real and left as-is.

## Consequences

- Purely additive, no engine-version bump.
- New engine module `loopDominance.js` (`computeLoopDominance`, plus
  `computeFlowShareScores`/`computeEquationScores`/`buildContext` exported
  for direct unit testing of each attribution rule in isolation).
- New "Loops" tab in the Execute area (`LoopDominancePanel.jsx`): a
  per-loop share-over-time chart (R/B coloured), a dominance strip, and
  each loop's current-interval share. Canvas link-thickness animation is
  explicitly deferred (touches edge rendering; ADR-031 territory) — the
  chart/strip deliver the analysis without it.
- AI hookup deferred to 4I on purpose (one PR later) — dominance series is
  exactly the grounding `buildLoopAnalysisPrompt` currently lacks.
- Tests: `loopDominance4G.test.js` — `computeFlowShareScores`'s split and
  zero-guard, `computeEquationScores`'s split/sum-to-1/zero-guard and the
  DELAY/INITIAL/stochastic exclusion (with a `LOOKUP` inclusion control),
  `buildContext`'s subscripted gate, and `computeLoopDominance`'s full
  pipeline: a hand-built, empirically-pinned births/deaths fixture whose
  dominance flips from a reinforcing to a balancing loop at a fixed
  interval, a shares-sum-to-1-or-0 invariant check across a whole run, and
  a null-propagation case (a loop through a DELAY-using variable stays
  `null` every interval without crashing the model's other loop).
