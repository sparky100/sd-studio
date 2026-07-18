# ADR-009 — Graphical Table-Function Curve Editor

**Status:** Accepted
**Date:** July 2026

## Context

`TableFunctionsTab.jsx`'s only editor for a table function's X/Y points is
a plain numeric row table — functional, but hard to eyeball the shape of a
non-linear relationship compared to the graphical drag-the-curve editor
every established SD tool (Stella, Vensim) offers.

## Decision

**Augment, not replace.** Precise numeric entry still matters for
professional/consultancy use (typing an exact value beats eyeballing a
pixel position), so the row table stays as-is; a new toggle switches to a
graphical curve-drag view of the same `xyData`, both operating on the exact
same underlying array.

**Hand-rolled SVG + pointer events, no new dependency.** A handful of
draggable points (typically 2-20) doesn't need a charting/drag library —
plain SVG circles with `onPointerDown`/`onPointerMove`/`onPointerUp` is
enough, and avoids pulling in a dependency for something this small.

**Coordinate math lives in a separate pure module
(`tableCurveMath.js`), not inline in the component.** Simulating realistic
pointer-drag gesture sequences in jsdom is brittle and doesn't test much
beyond "does the event fire" — the actual logic worth testing is the
data-space ↔ screen-space coordinate transform, which is ordinary pure math
and easy to verify directly.

**Dragging never reorders points.** Consistent with the existing row
editor's behavior (a manually-typed X value can already go out of order,
producing the existing "X values must be strictly increasing" warning) —
the curve editor doesn't silently re-sort on drag either. Same invariant,
same warning, same behavior in both edit modes.

**Scope-down: scalar table functions only.** A subscripted table-function
input is already a validator error (E11, added when arrays/subscripts
shipped) — per-element curve editing isn't attempted here either.

## Consequences

**Good:**
- No new dependency for a small, self-contained interaction.
- Coordinate transform logic is unit-tested directly; the fragile part
  (simulated pointer gestures) isn't tested at all, which is the right
  trade-off — dragging is exercised manually/visually, not in CI.

**Trade-offs:**
- No snapping/grid-alignment while dragging — free-form pixel-precision
  placement only, rounded to 3 decimals on release.
- No keyboard-accessible point manipulation in the graphical view (mouse/
  touch only) — the row table remains the accessible path for the same
  edits.
