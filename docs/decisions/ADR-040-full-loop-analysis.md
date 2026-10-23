# ADR-040: Full Loop Analysis

**Status:** Accepted
**Date:** October 2026

## Context

ADR-036's loop dominance reconstructs link scores from a finished run. That
leaves two kinds of model out:

- **Loops through delays.** A `DELAY1`/`DELAY3`/`SMOOTH`/`SMOOTH3`/
  `DELAY_N`/`SMOOTH_N`/`DELAY_FIXED`/`INITIAL` call depends on integrator
  state the run doesn't keep, so any loop through one was unscored.
- **Models with too many loops.** Johnson's enumeration lists every loop.
  The UK energy pathways model (40 stocks, 63 flows, 196 auxiliaries) had
  not finished at 200,000 loops. Capped at 10,000, the loops kept were the
  first ones found, not the important ones.

PR #206 stopped ranking such models ("say plainly when a model is beyond
it"). It recorded that scoring through delays and a strongest-path search
had been discussed and not taken up. The product owner has since asked for
both, as a separate analysis run rather than something worked out after
every run.

## Decision

### A special run, on request

**Run → Dominance** offers **Run full loop analysis** when the quick
analysis can't take the model, or some of its loops can't be scored. The
MCP's `loop_loop_dominance` takes `analysis: "full"`. Neither runs it
unasked.

`runFullLoopAnalysis` (`src/engine/fullLoopAnalysis.js`) runs the model
again with a new integrator option, `traceCalls`. At every saved step it
records each scalar stateful call: what it returned, its arguments, and an
exponential delay's stage levels (`levels()` on the delay states). A
`DELAY_FIXED` also reports its pipeline length (`lagSteps`). The run saves
every DT step, up to `MAX_ANALYSIS_STEPS` (5,000). Beyond that it keeps the
model's SAVEPER and says so. This takes up ADR-036's "recompute at full
resolution" follow-up, but only for this run. Ordinary runs are unchanged
(test: same series with tracing on and off).

A call evaluated in an `IF_THEN_ELSE` branch not taken at a step is `NaN`
there, never a stale value. Each trace entry is stamped with the evaluation
it came from, and the snapshot copies only those from its own evaluation.

### Each stateful call becomes a hidden node

In the analysis graph, each call is a node between the variables its
arguments read and the variable that uses it. Equation attribution then
treats the call as an ordinary input (its recorded value is in scope).

- **Exponential delays.** In this engine (`delays.js`) these are cascades of
  first-order stages `L' = (u − L)/τ`. Loops That Matter expands a stage
  into a flow `f = (u − L)/τ` filling a stock `L`. The equation link
  `u → f` scores `|Δu/τ| / |Δf|`, and `f → L` (the stock's single flow)
  scores `|Δf| / Δf`. Their product is `|Δu| / (Δu − ΔL)`. A call scores the
  product over its stages, times the attribution of each input within the
  call's input expression. A test checks that a loop through `SMOOTH` (and
  `DELAY3`) scores exactly as the same model written out as stocks and flows
  does.
- **`DELAY_FIXED`** passes its input through `lag` saved intervals later.
  The link score at interval *i* is the output's change over the input's
  change at *i − lag* (≈ 1), times the input attribution at *i − lag*.
  Before anything has come out it is 0. The lag is the pipeline length over
  the save cadence, checked against the trace for ±1. Under RK4 the buffer
  receives the last sub-stage's input, which is the next step's.
- **`INITIAL`** is constant after the first step, so it has no incoming
  link. A loop through it carries nothing, which is correct: `INITIAL` cuts
  feedback.
- **`TREND`/`FORECAST`/`NPV`/`SAMPLE_IF_TRUE` and random draws** are still
  unscored on the way in. Their recorded value lets the rest of the
  equation using them be scored, which the quick analysis couldn't do.
- **A delay time that changes during the run** is unscored on that link
  only. A constant one moves nothing.

The internal smoothing loop of each delay (`L → f → L`) is not counted as a
loop of the model.

### Loops are found, not listed

At each interval (at most `MAX_SEARCH_INTERVALS`, 400, evenly spaced), a
strongest-path search runs from every stock, after Eberlein & Schoenberg
(2020), "Finding the loops that matter". It is a depth-first walk along
links in order of |score|. It abandons a path at a variable already reached
by a stronger path, and records every loop it closes back at the start. The
union over the run (strongest `MAX_DISCOVERED_LOOPS`, 2,000) is the set
analysed. Each interval's relative scores are normalised over that set.

The search is a heuristic, and a loop that never carries any of the
behaviour can't be found. On the test models it finds every loop that
reaches 0.1% of the behaviour, and its shares match the quick analysis to
4 decimal places. On the COVID model it misses one loop whose share never
exceeds 0.003%. On the other fixtures they match exactly. Every surface
says the shares are shares of the loops found.

Hidden call nodes fold into the variable that uses them, so a loop reads,
highlights and is named as variables only. `via` lists the delays it passes
through. Link ids, `stableId` and R/B type follow `loops.js`, and a loop
the structural list also has gets the same `stableId`. When two loops
differ only in which delay inside one equation they pass, the second gets a
suffixed `stableId`. A loop not in the structural list is highlighted on
the canvas from its own node ids (`highlightLoopNodeIds`).

### Loops for one output

Model-wide shares rank loops by how much of all the model's change they
carry. On a large model that can be led by bookkeeping loops (a stock of
old plant draining through its own retirement flow) that have little to
do with the result being asked about. So the analysis can rank loops for
one output instead (the panel's "Loops for" picker; the MCP's `output`).

A loop's score for output *y* at an interval is its loop score times its
**reach**: the strongest path, by the product of |link score|, from any
variable on the loop to *y*. It is found by a backward search from *y*
with the same pruning as the loop search. A loop through *y* has reach 1.
Loops that never reach *y* are dropped, and relative shares are normalised
over the rest. Link scores can exceed 1 (two inputs moving in opposite
directions), so reach can too. This is a weighting for ranking, not a
partition of *y*'s change.

The panel lists the headline outputs (`experimentDefaults.outputVariables`)
first. Changing the output re-runs the scoring, and the result is cached
per output and run.

### Output

The result has the same shape as `computeLoopDominance`'s, plus `method:
'full'` and a `full` block:
- what was searched;
- how many delays were scored;
- whether the run was at full resolution;
- which calls couldn't be scored.

The panel, summary, ranking and AI grounding read it unchanged.

## Consequences

- New `src/engine/fullLoopAnalysis.js`. `integrator.js` gets `traceCalls`
  and `delays.js` gets `levels()`/`lagSteps`, both purely additive. No
  engine-version bump: ordinary runs are unchanged.
- The worker gets a `FULL_LOOP_ANALYSIS` message with progress. The UI gets
  `useFullLoopAnalysis` (cached per run) and a `FullAnalysisBox` on Run →
  Dominance. The quick analysis stays one click away.
- `loopAnalysisLimitWords` now says the quick analysis can't rank the
  model, and that a full loop analysis can.
- MCP 0.7.0: `loop_loop_dominance` takes `analysis: "full"` and `output`, and a quick
  answer that can't take the model points to it.
- On the UK energy pathways model it takes about 1.4 s in the engine
  (0.8 s of it the run). It finds 89 loops over 384 intervals and scores
  10 `DELAY_FIXED` delays. For household cost including taxes, procurement
  following electrified demand leads under current policy (30% of the time
  in charge), and boiler replacement turnover under Onward (50%).
- The full analysis re-runs the model with its saved values. A result from
  a slider preview is analysed as the saved model at the same settings and
  seed.
- Subscripted models remain out of scope, as in ADR-036.
