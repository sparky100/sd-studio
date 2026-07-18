# ADR-008 — Canvas Auto-Layout and Annotation Nodes

**Status:** Accepted
**Date:** July 2026

## Context

New nodes on the Visual Designer canvas get a simple deterministic grid
position on creation (`autoPosition()`); beyond that, layout is entirely
manual dragging. There's no "tidy up" button, and no way to add a free-text
note to the canvas (a sticky-note-style annotation, common in every
established SD tool for explaining a diagram section without cluttering
variable descriptions).

## Decision

**Auto-layout: `dagre`, applied as a one-shot action, not continuous.**
`dagre` is a small, synchronous, dependency-light graph-layout library and
the standard pairing with React Flow for this kind of diagram — a good fit
since the stock/flow/causal-link graph is naturally a layered DAG most of
the time. It's a narrow-purpose layout algorithm, not a state-management or
styling library, so it doesn't conflict with the stack's specific bans
(no Redux/Zustand, no CSS framework) the same way the existing
`html2canvas`/`docx`/`fast-xml-parser` dependencies don't. `elkjs` is the
documented upgrade path if a later feature (e.g. sector "frames" as true
compound nodes) needs constraint-based layout dagre doesn't support — not
chosen now because today's need (a "tidy up" button) doesn't require it.

An "Auto-layout" toolbar button recomputes positions for every node in one
shot and writes them into `model.graph.nodes` — the exact same field manual
dragging already updates (`onNodeDragStop`). There's no separate
"auto-layout mode"; it's a one-time action, like a formatting command, not
a persistent layout engine that fights manual dragging afterward.

**Annotations: a new top-level `annotations` array, positioned through the
same `graph.nodes` mechanism as every other node.**
```js
annotations: [{ id, text, color }]   // position comes from graph.nodes[id], like stocks/flows/etc.
```
Kept deliberately outside `stocks`/`flows`/`auxiliaries`/`constants` — an
annotation carries no simulation semantics at all, so the engine and
validator ignore it entirely (no id-crossover with the equation-parser's
variable-name space, no risk of an annotation accidentally shadowing a real
variable name). A new `AnnotationNode.jsx` component renders it as an
editable sticky note (double-click to edit text, like the existing
`EditableLabel` pattern used elsewhere, but multi-line since notes are
often longer than a variable name).

## Consequences

**Good:**
- Auto-layout reuses the exact same `graph.nodes` write path as manual
  dragging — no new state, no new persistence concept.
- Annotations are structurally isolated from the simulation model, so
  there's no possibility of an annotation affecting equation parsing,
  validation, or engine output.

**Trade-offs:**
- One-shot auto-layout can reorder a diagram a user had manually arranged
  for readability — acceptable since it's an explicit, undoable (via
  session undo/redo) user action, not automatic.
- No annotation resizing/font-size control in this pass — fixed-size note
  with wrapping text only.
- `elkjs` (the upgrade path for sector "frame" compound-node layout) is
  deliberately not adopted now — that's the next ADR's problem if/when
  draggable sector frames are built.
