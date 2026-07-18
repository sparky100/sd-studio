# ADR-007 — Sub-Model / Sector Organization

**Status:** Accepted
**Date:** July 2026

## Context

The Visual Designer canvas is one flat diagram — every stock, flow,
auxiliary, and constant lives on the same surface with no way to group
related variables into a named "sector" or "sub-model" (e.g. "Production,"
"HR," "Finance"). Large professional models need this to stay navigable.

## Decision

**Schema: a `sectorId` field directly on each variable, plus a top-level
`sectors` registry** — not a second parallel array of node-id lists per
sector. `VisualDesigner.jsx`'s existing `onNodesDelete` already juggles five
parallel arrays to keep in sync on delete (`stocks`, `flows`, `auxiliaries`,
`constants`, `tableFunctions`, plus `causalLinks` and `graph.nodes`); a
group-membership array would be a sixth thing to keep consistent on every
delete. A field on the variable itself needs no extra bookkeeping — deleting
a variable naturally takes its sector membership with it.

```js
sectors: [{ id, name, color }]   // new top-level field
```
Stocks, Flows, Auxiliaries, and Constants each gain an optional
`sectorId: id | null`. Table functions are left out for now — they're
usually tightly coupled to the one variable that uses them and rarely need
independent grouping.

**Color-tag + filter MVP, not draggable canvas "frames".** `@xyflow/react`
does support parent/group nodes natively (`parentId`, `extent: 'parent'`),
which would give true draggable containment — but that's a materially larger
rendering-risk lift (nested drag/resize/z-order semantics) for this pass.
Instead: a "Sectors" floating panel (visually parallel to the existing
"Loops" panel) lists sectors as clickable chips; selecting one dims every
node that isn't a member, reusing the same node-`style` mechanism the
loop-hover highlight already uses. If usage shows real demand for actual
draggable frames, that's a follow-up ADR — `parentId` grouping is the
documented upgrade path, not something this ADR forecloses.

**Zero engine/validator-blocking impact.** `sectorId` is purely
organizational — the engine never reads it. An unknown `sectorId` (e.g. a
sector deleted while still referenced) is a validator **warning**, not an
error, since it can't affect simulation correctness, only canvas display.

## Consequences

**Good:**
- No new parallel bookkeeping structure — sector membership deletes itself
  along with the variable, for free.
- Reuses an existing, already-tested canvas-dimming mechanism rather than
  introducing new React Flow interaction code.

**Trade-offs:**
- No true visual containment (a "frame" you can drag as a unit) — sectors
  are a filter/highlight, not a spatial grouping on the canvas itself.
- Table functions can't be sector-tagged in this pass.
- No nested/hierarchical sectors (a sector can't contain sub-sectors) —
  flat list only, matching the "single dimension" spirit of keeping this
  scope-down defensible rather than open-ended.
