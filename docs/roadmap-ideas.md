# Roadmap Ideas — Deferred Items

This file captures product thoughts, feature requests, and design ideas
that came up during Sprint S0–S17 planning discussions but were **not**
selected for implementation. Keeping them here so they aren't lost.

Nothing here is committed to any future sprint — items may be promoted,
revised, or discarded as priorities evolve.

> **Owner: Simon Parkinson** (`@sparky100`). Items are promoted into, or
> discarded by, the October 2026 plan
> ([reviews/2026-10/README.md](reviews/2026-10/README.md)) — that plan is the
> place a deferred idea becomes scheduled work. Most of what is here now
> appears in that plan as a phase row (the model-quality linter, the
> version diff, the molecule library, the XMILE export completeness, the
> model documentation), and the two lists should be read together rather
> than separately.

---

## Constants as nodes on the canvas

**Status: ✅ Already implemented.** `ConstantNode.jsx` renders constants
as dashed-circle nodes. No further action needed.

## Text annotation enhancements

Sticky-note annotations exist today (`AnnotationNode.jsx`). Possible
future enhancements that came up but weren't scoped:

- Resizable annotation nodes (drag corner to resize)
- Rich-text formatting (bold, italic, bullet lists)
- Arrow/highlight annotations that point to specific nodes
- Annotation layers (toggle visibility by layer)

## Connection restrictions between node types

Currently, any node can be connected to any other node via causal links.
The recommendation was a **non-blocking warning**, not hard validation:

- "Auxiliary-to-auxiliary links are typically not needed — the equation
  dependency already captures this."
- "Constant-to-constant links have no numerical effect."

Carried forward as a small UX enhancement, not a correctness concern.

## Ghost / duplicate-location nodes

When two nodes occupy the same canvas position (which happens during
import or copy-paste), there's no visual indication. Real value once
diagrams grow, but requires a schema change (`model.graph.nodes` stores
positions — disambiguation would need an `offset` counter or a push-apart
algorithm at render time).

## Sectors v2 — true collapsible sub-models

**Status: ✅ Implemented** as "sub-models" — see
`docs/decisions/ADR-024-sub-models.md`. Sectors upgraded in place to
`subModels`/`subModelId`; canvas containers auto-fit their members and
collapse to a small box (Figma-"Group"-style auto-fit, not `parentId`/
`extent:'parent'` node-nesting — see the ADR's Trade-offs for why that
fuller containment model is a documented but not-yet-taken follow-up);
collapse state is shared between Design and Run/Flow-replay, with a
headline-variable sparkline shown when collapsed in Run view; duplicating
a sub-model stamps out an independent copy with internal wiring remapped
and boundary links left untouched.

Deliberately **not** built in this v1 (named in the ADR as future upgrade
paths, not foreclosed):
- Live-linked template/instance reuse (Simulink referenced-subsystem /
  AnyLogic composite-agent style) — today's duplicate is a one-time
  stamp-out, never a synced template.
- Cross-model sub-model library/sharing.
- Drag-to-join-a-container gesture (membership is set via multi-select
  "Add to sub-model…" or a variable's own editor field only).
- True `parentId`/`extent:'parent'` containment where dragging the
  container carries its members with it.
- Sector-local variables (scoped name resolution) and sub-model-scoped
  output-chart visibility — not attempted.
- Nested sub-models (a sub-model containing sub-sectors) — flat list only.

Proposed next step: `docs/decisions/ADR-042-sub-model-interfaces-testing-and-library.md`
(declared ports, testing a sub-model on its own, and a copy-based library with
provenance; live-linked instances stay out of scope).

## Model-quality linter

A cross-cutting idea tying together equation references, causal
links, and units: a "model health" scorecard that checks for:

- Unused auxiliaries (W3 exists but is weak — uses string `.includes()`
  rather than AST-level reference tracking; could be improved)
- Causal-link-to-equation mismatch (equation references a variable but
  no causal link exists — or a link exists but the equation doesn't
  reference the linked variable)
- Dimensional consistency score across all equations (W7 today, but
  marked as debatable for stock-vs-rate comparisons)
- Variables referenced in the equation but missing from the canvas
  (orphaned reference from copy-paste)

This would pull together the three features (#1 equation parser,
#7 causal links, #8 units checking) into one coherent viewport.

## Results presentation follow-ups

The small-multiples view added in Sprint S18 is the first step. Natural
next steps that were discussed but not built:

- **Dual-axis / normalized-axis chart**: overlay series with very
  different scales (e.g., stock level vs. a flow rate) on the same
  chart with separate Y-axes or normalized to [0,1].
- **Combined chart + table split view**: show the chart on top and the
  data table on the bottom, synced by row selection.
- **Annotated chart markers**: drop vertical markers at times of
  interest (event milestones, pulse timing, policy change points).
- **Export chart as PNG**: canvas-to-image download.

## Live editing collaboration (Phase B)

Phase A (named access control) shipped in Sprint S17. Phase B (live
simultaneous co-editing) was explicitly deferred — see ADR-011 for
reasons. Conflict resolution strategy (Operational Transform / CRDT)
would need to be chosen and implemented before any co-editing work
starts.
