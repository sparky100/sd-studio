# ADR-015: Ghost/Shadow Variables

**Status:** Accepted
**Date:** 2026-07-29

## Context

The Visual Designer draws one canvas node per variable, positioned by
`model.graph.nodes[variableId]`. A variable referenced from many places in
a model (a shared "utilization rate" auxiliary feeding half a dozen flows
scattered across the diagram, say) gets one node with a causal-link arrow
stretching to every consumer — often crossing the whole canvas, tangling
with unrelated edges, and making the diagram hard to read even though the
underlying model logic is simple.

Vensim, Stella, and other established SD tools solve this with a "ghost"
or "shadow" variable: the same variable can appear as more than one node on
the diagram — same equation/value/identity underneath — so a nearby
duplicate placement can absorb the local causal links instead of one arrow
snaking across the canvas. The simulation engine (`equations.js`/
`integrator.js`) is confirmed name-keyed, not id-keyed, so it has zero
awareness of how many canvas nodes represent a variable and needs no
changes to support this.

## Decision

**Additive `model.graph.ghosts` array, not a restructured `graph.nodes`.**
```js
model.graph = {
  nodes:  { [variableId]: { x, y } },   // unchanged — primary placement
  ghosts: [ { id, variableId, x, y } ], // NEW — extra placements only
};
```
The alternative considered was turning `graph.nodes` itself into a
1:many map (`{ [variableId]: [{x,y}, ...] }`). Rejected: every existing
read of `model.graph.nodes[variableId]` across the codebase (auto-layout,
duplicate/paste position offsets, XMILE export, version-history diffing,
the reference-model fixtures) treats it as exactly one `{x, y}` — changing
its shape would touch every one of those call sites and risk silently
breaking any that weren't updated, for a feature only a minority of
variables in a minority of models will ever use. A separate additive array
means every one of those existing reads is correct unchanged, `graph.ghosts`
defaults to `[]`/absent on every model that predates this feature with zero
migration, and the new code (`ghosts.js`) is the only place that has to
know ghosts exist at all.

A ghost entry stores only `{ id, variableId, x, y }` — never `name`,
`equation`, or `value`. A ghost's rendered row (name, equation, current
value, scrub/replay data) is always looked up live from `variableId` in
`model.auxiliaries`/`constants`/`tableFunctions`, so editing the equation
once updates every ghost instantly with no sync step, and there is no
"stale ghost" state to accidentally ship.

**v1 scope: only auxiliaries, constants, and table functions are
ghostable. Stocks and flows are not**, enforced at the logic layer
(`ghosts.js`'s `ghostableKind()` returns `null` for a stock/flow id, not
just by omitting menu items for them). Reasoning:

- Causal-link edges (auxiliary/constant/table-function influence arrows)
  are purely informational and already render via *floating* geometry —
  `edgeGeometry.js`'s `getFloatingEdgeParams` computes the attachment point
  live from wherever the node currently sits. Redirecting one end of a
  causal link to whichever physical instance of a variable is nearest is a
  pure rendering choice with no model-semantics risk.
- Stock↔flow pipe edges are the opposite: physical, cardinality-1 (a flow
  has exactly one source and one destination stock), and deliberately
  fixed-handle rather than floating — an existing code comment in
  `VisualDesigner.jsx` notes this preserves the left-to-right
  flow-reading convention SD diagrams rely on. Ghosting a stock or flow
  would mean a pipe edge has to pick which of several physical instances
  of the stock it connects to, with no principled way to choose (unlike a
  causal link, "nearest" isn't obviously right for a mass-conservation
  connection) — an ambiguous pipe-matching problem this ADR deliberately
  avoids by not creating it.

**Nearest-instance resolution is render-time only, never stored.** A
causal link's `fromId`/`toId` in `model.causalLinks` are always real
`variableId`s — never a ghost id — enforced at every write path
(`onConnect`, `resolveReconnect`). Which physical instance an edge visually
connects to is recomputed on every render from the live React Flow `nodes`
state (`ghosts.js`'s `buildInstancesByVariableId` +
`resolveNearestInstancePair`), the same way `edgeGeometry.js` already
recomputes floating attachment points live rather than storing them. This
keeps the stored model simple (one causal link per variable pair, exactly
as before ghosts existed) and means the zero-ghost case is provably
identical to today's rendering — `resolveNearestInstancePair` degrades to
returning the primary ids verbatim when neither end has a ghost.

**Ghost canvas node ids are namespaced (`ghost:` prefix) rather than
generated from the same id space as real variables**, so a ghost's React
Flow node id can never collide with a real variable id, and any code path
can distinguish "is this id a ghost" with a plain prefix check
(`isGhostNodeId`) without needing to know the model shape.

**XMILE import/export does not round-trip ghosts in v1.** `src/engine/
xmile.js` has no `<alias>` element handling at all today (confirmed: zero
matches for "alias" in that file) — this is a clean deferral onto a file
that doesn't touch the ghost concept yet, not an unfinished half-feature.
A model exported to XMILE and reimported loses its ghost placements (every
variable still exports/imports correctly as exactly one node, from its
`graph.nodes` primary position) but keeps full simulation fidelity, since
ghosts carry zero simulation semantics. Adding `<alias>` support (XMILE's
own name for this same concept) is the natural extension point when XMILE
round-tripping of canvas layout becomes a priority.

## Consequences

**Good:**
- Zero migration for existing models — `graph.ghosts` defaults to
  empty/absent, and every existing read of `graph.nodes` is untouched.
- The simulation engine needed no changes at all (confirmed name-keyed,
  not id-keyed) — this is purely a canvas/UI feature.
- The zero-ghost case is provably identical to pre-existing rendering
  behavior (`resolveNearestInstancePair`'s degrade-to-primary invariant),
  so shipping this cannot regress any model that never uses a ghost.
- `ghostableKind()` being the single v1-scope enforcement point (used by
  both the context-menu gating and `buildGhostNodes`' defensive skip of a
  dangling/miskinded ghost entry) means the stock/flow exclusion can't be
  bypassed by a hand-edited or imported model with a stray ghost entry.

**Trade-offs:**
- No stock/flow ghosting in v1 — a model where a *stock* (not an
  auxiliary) is the widely-referenced hub still has the original
  long-arrow problem. Deferred rather than solved with an ambiguous
  pipe-matching heuristic; a future ADR can revisit this if it turns out
  to matter in practice, likely by ghosting the stock's *value display*
  without ghosting its pipe connections. **Done in ADR-043** (value-only stock aliases).
- Ghost placements don't survive an XMILE export/reimport round-trip
  (though the model's simulation behavior and every variable's primary
  placement do). Import/export of every other canvas concept (annotations,
  sectors) has the same XMILE-silence today, so this isn't a new category
  of gap.
- `resolveNearestInstancePair`'s nearest-by-distance heuristic is
  recomputed on every render off live node positions — cheap in practice
  (a handful of instances per variable, memoized on `[nodes,
  model.graph.ghosts]`), but a model with pathologically many ghosts of
  the same widely-referenced variable would pay a proportionally larger
  per-render cost. Not a concern at today's model sizes.
