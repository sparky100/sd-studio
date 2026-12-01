# ADR-041: Loop Dominance on Subscripted Models

**Status:** Accepted
**Date:** October 2026

## Context

ADR-036 kept subscripted models out of loop dominance: any model with one
subscripted stock, flow, auxiliary or constant came back
`unsupported: 'subscripted'`, from the quick analysis, the full loop
analysis (ADR-040) and the per-output ranking alike. The reason given was
the aggregations: which element should the movement of a `SUM` be
attributed to? Models that would naturally be arrayed (customer segments in
a supply business, regions, technologies) had to be written out by hand, or
had no loop analysis at all.

## Decision

### Score the element model

To the integrator, a subscripted variable is one scalar per (composite)
element, each evaluated from the same equation or its except-clause. Loop
dominance now runs on exactly that: `subscriptFlatten.js` writes the model
out with every element as a scalar variable of its own, resolving each
reference the way the integrator does at that element:

- a bare reference to a variable on the same dimensions, in the same order,
  is that variable at the same element;
- `Var[A, B]` is that one element;
- `SUM(Var)` is the sum of the element variables, `MEAN` that sum over the
  element count, `VMAX`/`VMIN` a chain of two-argument `MAX`/`MIN`;
- an element's `exceptEquations` entry is its equation;
- a subscripted constant becomes one constant per element.

The run's per-element series are split to match. The scalar analyses
(`computeLoopDominance`, `computeFullLoopDominance`) then run unchanged.

The aggregation question answers itself once the aggregate is written out:
Loops That Matter moves one input at a time, so the link from
`Customers[East]` to `SUM(Customers)` is scored by moving only
`Customers[East]` — exactly its own change. Only the element that is the
maximum moves a `VMAX`. Nothing is guessed. The test that pins this: an
arrayed model gives the same loops and the same scores, interval by
interval, as the same model written out by hand
(`tests/engine/loopDominanceSubscripts.test.js`).

### Names and ids

An element variable's id is the override key form (`<id>::<element>`,
ADR-033), its name `Name[element]` (`Name[a, b]` for 2+ dimensions), the
way an equation indexes it. Loops therefore read per element:
"Customers[SME] → Churn[SME] → Customers[SME]".

### Per element, and what it is in Design

Loops are reported per element, not summed into Design's loops: segments
behave differently, and which segment's loop is in charge is the answer a
modeller wants. Each element loop also carries:

- `baseNodeIds`: the model's own variables on it, which the diagram
  highlights;
- `elements`: the elements it runs through;
- `baseStableId`: the stableId of the Design loop it is an instance of, or
  null when, read per variable, it is not a simple loop (it passes one
  variable at two elements — possible through an aggregate or an indexed
  reference to another element).

The Design canvas, which shows Design's loops, folds the element loops into
their Design loop: time in charge and mean share add up (one loop is in
charge per interval), the peak share is the largest instance's.

The "Excel or Loop?" check counts control passing between elements of one
Design loop as no hand-over at all.

### The full loop analysis and one output

`traceCalls` now records stateful calls inside arrayed equations, per
element, under the element's id, so loops through a `SMOOTH` in an arrayed
equation are scored like any other. `target` takes one element
(`Customers[SME]` or `<id>::SME`) or a whole subscripted variable; a loop
then reaches the variable as strongly as it reaches any of its elements.
The Run → Dominance picker offers the whole variable and, up to 12
elements, each element.

### What is still out

`unsupported: 'subscripted'` remains, now with `unsupportedReason`, for a
model a part of which can't be written per element:

- `table`: a table function reads a subscripted input (table functions are
  scalar, ADR-004 — and E11 already refuses that model outright, so in
  practice this is reached only by a model that cannot run);
- `unreadable`: an equation doesn't parse, or refers to a subscripted
  variable in a way the validator rejects or only warns about (the
  duplicate-name warning W21 can point a bare reference at the wrong
  variable).

A drawn causal link on a subscripted variable is kept per element only where
an equation backs it (same polarity). One no equation backs scores 0
anyway, and is dropped from the element model.

### Size, the cap, and what it counts (amended December 2026)

Element loops multiply, so the quick analysis's loop cap used to count
*instances*: seven stocks with 2,372 genuine loops ranked unsegmented, and
was refused outright at five segments (11,860 element loops, past the
10,000 cap) even though the segments added no mechanism. The cap now counts
**distinct Design loops** — `designCycleKey` of the loop's variables, the
same key the canvas folds element copies by — with two safety valves on
instances (`MAX_LOOP_INSTANCES` per mechanism, `MAX_ELEMENT_LOOPS` overall)
for a genuinely explosive cross-element model. Every instance is still
enumerated and scored, because a Design loop's share is the sum of its
copies' shares; only the *cap* changed.

When the quick analysis still can't rank a model, Run → Dominance starts the
full loop analysis once for that run instead of showing an empty page, and
Design's loop notice offers it in place. The full analysis's strongest-path
search is built for exactly the models the quick one refuses.

One consequence worth stating: a feedback path that passes a shared aggregate
twice (segment A → total → segment B → total → segment A) is not an
elementary cycle, so it is not enumerated. Each segment's own copy is, and
each copy's link scores are the real ones, so the per-segment answer is
exact; the cross-segment path is implicit in the total's movement rather than
listed as a loop of its own.

## Consequences

- No engine-version bump. A run with `traceCalls` records more (arrayed
  calls); a normal run is unchanged.
- `loopDominance.js`: `computeLoopDominance` and `structuralLoopLimit` read
  a subscripted model's element model (`onElementModel`); `buildContext`
  still refuses a subscripted model passed to it directly.
- The loop cap counts distinct Design loops for a subscripted model
  (`loops.js` `MAX_LOOPS`, with `MAX_LOOP_INSTANCES` and `MAX_ELEMENT_LOOPS`
  as instance safety valves). An unsegmented model's cap is unchanged.
- `fullLoopAnalysis.js`: `computeFullLoopDominance` likewise; `target` can
  be a list of nodes (a whole subscripted variable).
- MCP 0.8.0: `loop_loop_dominance` works on subscripted models; `output`
  takes an element or a whole subscripted variable.
